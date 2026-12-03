import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from bot import discord_bot
from bot.discord_bot import DetailedStatsEditModal, DetailedStatsReviewView
from db.database import Database
from services import vision_parser
from services.vision_parser import validate_detailed_stats_record


class _Channel:
    def __init__(self, channel_id=24680, name="player-stats"):
        self.id = channel_id
        self.name = name
        self.sent = []

    async def send(self, content=None, **kwargs):
        self.sent.append({"content": content, **kwargs})
        return SimpleNamespace(id=len(self.sent))


class _Response:
    def __init__(self):
        self.edited = None
        self.sent = None

    async def edit_message(self, **kwargs):
        self.edited = kwargs

    async def send_message(self, *args, **kwargs):
        self.sent = (args, kwargs)

    async def send_modal(self, modal):
        self.modal = modal


class _Attachment:
    filename = "detailed-stats.png"
    content_type = "image/png"

    async def read(self):
        return b"detailed statistics screenshot"


class _GroqResponse:
    status = 200

    def __init__(self, content):
        self.content = content

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, traceback):
        return False

    async def json(self):
        return {"choices": [{"message": {"content": json.dumps(self.content)}}]}


class _GroqSession:
    def __init__(self, content):
        self.content = content
        self.request = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, traceback):
        return False

    def post(self, url, **kwargs):
        self.request = (url, kwargs)
        return _GroqResponse(self.content)


def _record(**overrides):
    record = {
        "is_detailed_stats": True,
        "battle_rating": 91.7,
        "weapon_name": "M416",
        "weapon_time_seconds": 120,
        "damage": 1500,
        "eliminations": 8,
        "knock_outs": 2,
        "accuracy_pct": 40.0,
        "headshot_rate_pct": 25.0,
        "shots": 100,
        "hits_head": 10,
        "hits_body": 20,
        "hits_arms_legs": 8,
        "hits_hands": 1,
        "hits_feet": 1,
        "dist_0_30": 15,
        "dist_30_80": 15,
        "dist_80_120": 8,
        "dist_120_1000": 2,
        "survived_score": 91.7,
        "travel_km": 3.4,
        "survival_time_seconds": 656,
        "support_score": 40.0,
        "health_restored": 120,
        "rescues": 2,
        "assists": 3,
        "supplies_score": 25.0,
        "total_supplies": 8,
        "advanced_supplies": None,
        "weapons": [{"weapon_name": "M416", "time_seconds": 120}],
        "warnings": [],
    }
    record.update(overrides)
    return record


class PlayerDetailStatsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database = Database(str(Path(self.temp_dir.name) / "detail-stats.db"))
        self.database.connect()
        self.guild_id = 12345
        self.channel = _Channel()
        self.profile = self.database.submit_roster_profile(
            guild_id=self.guild_id,
            discord_user_id=67890,
            discord_username="player",
            discord_display_name="Player",
            uid="987654321",
            ign="[HLS] Player",
        )
        self.profile = self.database.review_roster_profile(
            self.guild_id,
            self.profile["discord_user_id"],
            "approved",
        )
        self.database.set_player_channel_link(
            self.guild_id,
            self.channel.id,
            self.profile["id"],
        )
        self.database.set_player_channel_link(
            self.guild_id,
            self.channel.id,
            self.profile["id"],
        )

    async def asyncTearDown(self):
        self.database.close()
        self.temp_dir.cleanup()

    def _command_context(self, channel_id=24680):
        channel = self.channel if channel_id == self.channel.id else _Channel(channel_id)
        context = SimpleNamespace(
            guild=SimpleNamespace(id=self.guild_id),
            channel=channel,
            author=SimpleNamespace(
                guild_permissions=SimpleNamespace(administrator=True)
            ),
            sent=[],
        )

        async def send(content=None, **kwargs):
            context.sent.append({"content": content, **kwargs})

        context.send = send
        return context

    async def test_admin_can_link_move_and_unlink_player_channel(self):
        context = self._command_context()
        with patch.object(discord_bot, "db", self.database):
            await discord_bot.cmd_set_player_channel.callback(context, uid="987654321")
        self.assertIn("now linked", context.sent[-1]["content"])
        self.assertEqual(
            self.database.get_player_channel_link(self.guild_id, self.channel.id)[
                "roster_profile_id"
            ],
            self.profile["id"],
        )

        new_context = self._command_context(33333)
        with patch.object(discord_bot, "db", self.database):
            await discord_bot.cmd_set_player_channel.callback(
                new_context,
                uid="987654321",
            )
        self.assertIn("moved this player's link", new_context.sent[-1]["content"])
        self.assertIsNone(self.database.get_player_channel_link(self.guild_id, 24680))
        self.assertIsNotNone(self.database.get_player_channel_link(self.guild_id, 33333))

        with patch.object(discord_bot, "db", self.database):
            await discord_bot.cmd_unset_player_channel.callback(new_context)
        self.assertIn("Removed", new_context.sent[-1]["content"])
        self.assertIsNone(self.database.get_player_channel_link(self.guild_id, 33333))

    async def test_unapproved_or_unknown_uid_is_rejected(self):
        context = self._command_context()
        with patch.object(discord_bot, "db", self.database):
            await discord_bot.cmd_set_player_channel.callback(context, uid="000000000")
        self.assertIn("not an approved roster player", context.sent[-1]["content"])
        self.assertEqual(self.database.get_player_channel_links(self.guild_id), [
            {
                "guild_id": self.guild_id,
                "channel_id": self.channel.id,
                "roster_profile_id": self.profile["id"],
                "discord_user_id": self.profile["discord_user_id"],
                "uid": "987654321",
                "ign": "[HLS] Player",
            }
        ])

    async def test_parsed_record_is_reviewed_and_saved_to_linked_player(self):
        message = SimpleNamespace(
            guild=SimpleNamespace(id=self.guild_id),
            author=SimpleNamespace(
                id=self.profile["discord_user_id"],
                guild_permissions=SimpleNamespace(administrator=False),
            ),
            channel=self.channel,
        )
        with (
            patch.object(discord_bot, "db", self.database),
            patch.object(discord_bot, "hash_image", return_value="detail-hash"),
            patch.object(
                discord_bot,
                "parse_detailed_stats_vision",
                new=AsyncMock(return_value=_record()),
            ),
        ):
            await discord_bot._handle_detailed_stats_screenshot(
                message,
                _Attachment(),
                self.database.get_player_channel_link(
                    self.guild_id,
                    self.channel.id,
                ),
            )
            review = self.channel.sent[-1]["view"]
            self.assertIsInstance(review, DetailedStatsReviewView)
            interaction = SimpleNamespace(
                guild_id=self.guild_id,
                user=SimpleNamespace(
                    id=self.profile["discord_user_id"],
                    guild_permissions=SimpleNamespace(administrator=False),
                ),
                response=_Response(),
            )
            await review.save.callback(interaction)

        saved = self.database._db.execute(
            """
            SELECT guild_id, roster_profile_id, uploaded_by, damage,
                   survival_time_seconds, weapons
            FROM player_detail_stats WHERE image_hash='detail-hash'
            """
        ).fetchone()
        self.assertIsNotNone(saved)
        self.assertEqual(saved["guild_id"], self.guild_id)
        self.assertEqual(saved["roster_profile_id"], self.profile["id"])
        self.assertEqual(saved["uploaded_by"], self.profile["discord_user_id"])
        self.assertEqual(saved["damage"], 1500)
        self.assertEqual(saved["survival_time_seconds"], 656)
        self.assertIn("M416", saved["weapons"])
        self.assertTrue(self.database.is_player_detail_duplicate(self.guild_id, "detail-hash"))

    async def test_validation_returns_warnings_for_inconsistent_values(self):
        warnings = validate_detailed_stats_record(
            _record(
                hits_head=10,
                hits_body=10,
                hits_arms_legs=0,
                hits_hands=0,
                hits_feet=0,
                dist_0_30=5,
                dist_30_80=5,
                dist_80_120=5,
                dist_120_1000=4,
                accuracy_pct=50,
                headshot_rate_pct=90,
                shots=100,
            )
        )
        self.assertEqual(len(warnings), 3)
        self.assertTrue(any("Body-part hits" in warning for warning in warnings))
        self.assertTrue(any("Accuracy" in warning for warning in warnings))
        self.assertTrue(any("Headshot rate" in warning for warning in warnings))

    async def test_parser_uses_current_model_and_converts_visible_times(self):
        parsed = _record(
            warnings=[],
            weapon_time_seconds="2:00",
            survival_time_seconds="10:56",
            weapons=[{"weapon_name": "M416", "time_seconds": "1:30"}],
        )
        session = _GroqSession(parsed)
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(vision_parser.db, "get_setting", return_value="custom-model"),
            patch.object(vision_parser._limiter, "acquire", new=AsyncMock()),
            patch.object(
                vision_parser.aiohttp,
                "ClientSession",
                return_value=session,
            ),
        ):
            result = await vision_parser.parse_detailed_stats_vision(
                b"\x89PNG\r\n\x1a\nmock"
            )

        payload = session.request[1]["json"]
        self.assertEqual(payload["model"], "custom-model")
        self.assertEqual(payload["reasoning_effort"], "none")
        self.assertEqual(payload["response_format"], {"type": "json_object"})
        self.assertTrue(result["is_detailed_stats"])
        self.assertEqual(result["weapon_time_seconds"], 120)
        self.assertEqual(result["survival_time_seconds"], 656)
        self.assertEqual(result["weapons"][0]["time_seconds"], 90)

    async def test_non_owner_upload_is_ignored_before_parser(self):
        message = SimpleNamespace(
            guild=SimpleNamespace(id=self.guild_id),
            author=SimpleNamespace(
                id=111,
                guild_permissions=SimpleNamespace(administrator=False),
            ),
            channel=self.channel,
        )
        parser = AsyncMock(return_value=_record())
        with (
            patch.object(discord_bot, "db", self.database),
            patch.object(discord_bot, "hash_image", return_value="ignored-hash"),
            patch.object(discord_bot, "parse_detailed_stats_vision", new=parser),
        ):
            await discord_bot._handle_detailed_stats_screenshot(
                message,
                _Attachment(),
                self.database.get_player_channel_link(
                    self.guild_id,
                    self.channel.id,
                ),
            )
        parser.assert_not_awaited()
        self.assertIn("Only this channel's linked roster player", self.channel.sent[-1]["content"])
        self.assertFalse(self.database.is_player_detail_duplicate(self.guild_id, "ignored-hash"))

    async def test_duplicate_image_is_rejected_without_parsing_or_saving(self):
        self.database.save_player_detail_stat(
            {
                "guild_id": self.guild_id,
                "roster_profile_id": self.profile["id"],
                "image_hash": "duplicate-hash",
                "uploaded_by": self.profile["discord_user_id"],
                "weapons": [],
            }
        )
        message = SimpleNamespace(
            guild=SimpleNamespace(id=self.guild_id),
            author=SimpleNamespace(
                id=self.profile["discord_user_id"],
                guild_permissions=SimpleNamespace(administrator=False),
            ),
            channel=self.channel,
        )
        parser = AsyncMock(return_value=_record())
        with (
            patch.object(discord_bot, "db", self.database),
            patch.object(discord_bot, "hash_image", return_value="duplicate-hash"),
            patch.object(discord_bot, "parse_detailed_stats_vision", new=parser),
        ):
            await discord_bot._handle_detailed_stats_screenshot(
                message,
                _Attachment(),
                self.database.get_player_channel_link(
                    self.guild_id,
                    self.channel.id,
                ),
            )
        parser.assert_not_awaited()
        self.assertIn("already been saved", self.channel.sent[-1]["content"])
        count = self.database._db.execute(
            "SELECT count(*) FROM player_detail_stats WHERE guild_id=?",
            (self.guild_id,),
        ).fetchone()[0]
        self.assertEqual(count, 1)

    async def test_non_detailed_screen_is_not_saved(self):
        message = SimpleNamespace(
            guild=SimpleNamespace(id=self.guild_id),
            author=SimpleNamespace(
                id=self.profile["discord_user_id"],
                guild_permissions=SimpleNamespace(administrator=False),
            ),
            channel=self.channel,
        )
        with (
            patch.object(discord_bot, "db", self.database),
            patch.object(discord_bot, "hash_image", return_value="wrong-screen"),
            patch.object(
                discord_bot,
                "parse_detailed_stats_vision",
                new=AsyncMock(return_value={**_record(), "is_detailed_stats": False}),
            ),
        ):
            await discord_bot._handle_detailed_stats_screenshot(
                message,
                _Attachment(),
                self.database.get_player_channel_link(
                    self.guild_id,
                    self.channel.id,
                ),
            )
        self.assertIn("doesn't look like", self.channel.sent[-1]["content"])
        self.assertFalse(self.database.is_player_detail_duplicate(self.guild_id, "wrong-screen"))

    async def test_edit_modal_updates_only_supported_fields_and_revalidates(self):
        review_record = {
            **_record(),
            "guild_id": self.guild_id,
            "roster_profile_id": self.profile["id"],
            "player_ign": self.profile["approved_ign"],
            "player_discord_user_id": self.profile["discord_user_id"],
            "uploaded_by": self.profile["discord_user_id"],
            "image_hash": "edit-hash",
        }
        review = DetailedStatsReviewView(review_record)
        modal = DetailedStatsEditModal(review)
        modal.weapon_name_input._value = "SCAR-L"
        modal.damage_input._value = "1800"
        modal.eliminations_input._value = "9"
        modal.knock_outs_input._value = "3"
        modal.shots_input._value = "100"
        interaction = SimpleNamespace(
            guild_id=self.guild_id,
            user=SimpleNamespace(
                id=self.profile["discord_user_id"],
                guild_permissions=SimpleNamespace(administrator=False),
            ),
            response=_Response(),
        )
        await modal.on_submit(interaction)
        self.assertEqual(review.record["weapon_name"], "SCAR-L")
        self.assertEqual(review.record["damage"], 1800)
        self.assertEqual(review.record["eliminations"], 9)
        self.assertEqual(review.record["knock_outs"], 3)
        self.assertEqual(review.record["shots"], 100)
        self.assertEqual(interaction.response.edited["view"], review)

    async def test_review_controls_are_limited_to_submitter_or_admin(self):
        record = {
            **_record(),
            "guild_id": self.guild_id,
            "roster_profile_id": self.profile["id"],
            "player_ign": self.profile["approved_ign"],
            "player_discord_user_id": self.profile["discord_user_id"],
            "uploaded_by": 999,
            "image_hash": "admin-upload",
        }
        review = DetailedStatsReviewView(record)
        player_interaction = SimpleNamespace(
            guild_id=self.guild_id,
            user=SimpleNamespace(
                id=self.profile["discord_user_id"],
                guild_permissions=SimpleNamespace(administrator=False),
            ),
            response=_Response(),
        )
        self.assertFalse(await review.interaction_check(player_interaction))
        self.assertTrue(player_interaction.response.sent[1]["ephemeral"])

        admin_interaction = SimpleNamespace(
            guild_id=self.guild_id,
            user=SimpleNamespace(
                id=111,
                guild_permissions=SimpleNamespace(administrator=True),
            ),
            response=_Response(),
        )
        self.assertTrue(await review.interaction_check(admin_interaction))


    async def test_old_database_migrates_detailed_stats_tables(self):
        old_path = Path(self.temp_dir.name) / "old.db"
        connection = sqlite3.connect(old_path)
        connection.execute("CREATE TABLE old_placeholder (id INTEGER PRIMARY KEY)")
        connection.commit()
        connection.close()

        migrated = Database(str(old_path))
        migrated.connect()
        try:
            tables = {
                row["name"]
                for row in migrated._db.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                )
            }
            self.assertIn("player_channel_links", tables)
            self.assertIn("player_detail_stats", tables)
            columns = {
                row["name"]
                for row in migrated._db.execute(
                    "PRAGMA table_info(player_detail_stats)"
                )
            }
            self.assertTrue(
                {
                    "guild_id",
                    "roster_profile_id",
                    "image_hash",
                    "uploaded_at",
                    "uploaded_by",
                    "weapons",
                    "advanced_supplies",
                }.issubset(columns)
            )
        finally:
            migrated.close()
