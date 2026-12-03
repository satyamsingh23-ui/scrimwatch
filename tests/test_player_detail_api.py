import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import httpx

from api import dashboard
from db.database import Database


def detail_record(
    *,
    record_id,
    weapon_name,
    shots,
    head,
    body,
    arms,
    hands,
    feet,
    distance,
    damage,
    eliminations,
):
    return {
        "id": record_id,
        "uploaded_at": f"2026-12-0{record_id} 12:00:00",
        "uploaded_by": 123,
        "image_hash": f"hash-{record_id}",
        "battle_rating": 90 + record_id,
        "weapon_name": weapon_name,
        "weapon_time_seconds": 60 * record_id,
        "damage": damage,
        "eliminations": eliminations,
        "knock_outs": 2,
        "accuracy_pct": 99.0,
        "headshot_rate_pct": 99.0,
        "shots": shots,
        "hits_head": head,
        "hits_body": body,
        "hits_arms_legs": arms,
        "hits_hands": hands,
        "hits_feet": feet,
        "dist_0_30": distance[0],
        "dist_30_80": distance[1],
        "dist_80_120": distance[2],
        "dist_120_1000": distance[3],
        "survived_score": 80,
        "travel_km": 2.5,
        "survival_time_seconds": 600,
        "support_score": 30,
        "health_restored": 100,
        "rescues": 1,
        "assists": 2,
        "supplies_score": 20,
        "total_supplies": 5,
        "advanced_supplies": None,
        "weapons": [],
    }


class PlayerDetailApiTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        hits = dict(shots=10, head=1, body=1, arms=0, hands=0, feet=0)
        self.records = [
            detail_record(
                record_id=1,
                weapon_name="M416",
                distance=(1, 1, 0, 0),
                damage=1000,
                eliminations=4,
                **hits,
            ),
            detail_record(
                record_id=2,
                weapon_name="M416",
                distance=(1, 3, 0, 0),
                damage=1500,
                eliminations=6,
                shots=20,
                head=2,
                body=6,
                arms=0,
                hands=0,
                feet=0,
            ),
            detail_record(
                record_id=3,
                weapon_name="AKM",
                distance=(0, 1, 1, 0),
                damage=500,
                eliminations=2,
                shots=10,
                head=1,
                body=3,
                arms=0,
                hands=0,
                feet=0,
            ),
        ]
        self.database = Mock()
        self.database.get_player_detail_records.return_value = {
            "player": {
                "roster_profile_id": 7,
                "ign": "[HLS] Ace",
                "uid": "123456789",
                "role": "starter",
            },
            "records": self.records,
        }
        self.database.get_approved_player_detail_records.return_value = [
            {
                "roster_profile_id": 7,
                "ign": "[HLS] Ace",
                "uid": "123456789",
                "role": "starter",
                **self.records[0],
            },
            {
                "roster_profile_id": 8,
                "ign": "No stats",
                "uid": "222222222",
                "role": "substitute",
                "id": None,
            },
        ]
        self.patch_db = patch.object(dashboard, "db", self.database)
        self.patch_db.start()
        self.addCleanup(self.patch_db.stop)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=dashboard.app),
            base_url="http://test",
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_weighted_accuracy_headshot_and_aggregate_breakdowns(self):
        response = await self.client.get(
            "/players/detail",
            params={"guild_id": 12345, "uid": "123456789"},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        weighted = payload["aggregates"]["weighted"]
        self.assertEqual(weighted["shots"], 40)
        self.assertEqual(weighted["hits"], 14)
        self.assertEqual(weighted["head_hits"], 4)
        self.assertAlmostEqual(weighted["accuracy_pct"], 35.0)
        self.assertAlmostEqual(weighted["headshot_rate_pct"], 100 * 4 / 14)
        self.assertAlmostEqual(
            payload["aggregates"]["body_part_hits"]["hits_head"]["share_pct"],
            100 * 4 / 14,
        )
        self.assertEqual(
            payload["aggregates"]["body_part_hits"]["hits_body"]["count"],
            10,
        )
        self.assertAlmostEqual(
            payload["aggregates"]["distance_hits"]["dist_30_80"]["share_pct"],
            62.5,
        )
        self.assertEqual(len(payload["aggregates"]["time_series"]), 3)
        self.assertNotIn("uploaded_by", payload["records"][0])

    async def test_per_weapon_totals_use_weapon_name_on_each_record(self):
        response = await self.client.get(
            "/players/detail",
            params={"guild_id": 12345, "uid": "123456789", "days": "all"},
        )
        weapons = {
            weapon["weapon_name"]: weapon
            for weapon in response.json()["aggregates"]["weapons"]
        }
        self.assertEqual(weapons["M416"]["record_count"], 2)
        self.assertEqual(weapons["M416"]["total_time_seconds"], 180)
        self.assertEqual(weapons["M416"]["avg_damage"], 1250)
        self.assertEqual(weapons["AKM"]["record_count"], 1)

    async def test_days_are_forwarded_and_missing_or_invalid_uid_is_rejected(self):
        response = await self.client.get(
            "/players/detail",
            params={"guild_id": 12345, "uid": "123456789", "days": "30"},
        )
        self.assertEqual(response.status_code, 200)
        self.database.get_player_detail_records.assert_called_once_with(
            12345,
            "123456789",
            days=30,
        )
        for days in ("0", "366", "recent"):
            invalid = await self.client.get(
                "/players/detail",
                params={"guild_id": 12345, "uid": "123456789", "days": days},
            )
            self.assertEqual(invalid.status_code, 400)
        for uid in ("abc123", "1" * 33):
            invalid = await self.client.get(
                "/players/detail",
                params={"guild_id": 12345, "uid": uid},
            )
            self.assertEqual(invalid.status_code, 400)

    async def test_only_approved_players_are_returned_in_comparison_summary(self):
        response = await self.client.get(
            "/players/detail-summary",
            params={"guild_id": 12345},
        )
        self.assertEqual(response.status_code, 200)
        self.database.get_approved_player_detail_records.assert_called_once_with(12345)
        players = response.json()["players"]
        self.assertEqual([player["uid"] for player in players], ["123456789", "222222222"])
        self.assertEqual(players[0]["record_count"], 1)
        self.assertEqual(players[1]["record_count"], 0)
        self.assertIsNone(players[1]["avg_damage"])
        self.assertEqual(players[0]["avg_damage_count"], 1)
        self.assertEqual(
            response.json()["roster_average"]["avg_damage_count"],
            1,
        )

    async def test_summary_average_reports_non_null_sample_count(self):
        records = [
            detail_record(
                record_id=1,
                weapon_name="M416",
                distance=(1, 1, 0, 0),
                damage=681,
                eliminations=4,
                shots=10,
                head=1,
                body=1,
                arms=0,
                hands=0,
                feet=0,
            ),
            detail_record(
                record_id=2,
                weapon_name="M416",
                distance=(1, 1, 0, 0),
                damage=1113,
                eliminations=6,
                shots=10,
                head=1,
                body=1,
                arms=0,
                hands=0,
                feet=0,
            ),
            detail_record(
                record_id=3,
                weapon_name="AKM",
                distance=(1, 1, 0, 0),
                damage=None,
                eliminations=None,
                shots=10,
                head=1,
                body=1,
                arms=0,
                hands=0,
                feet=0,
            ),
        ]
        self.database.get_approved_player_detail_records.return_value = [
            {
                "roster_profile_id": 7,
                "ign": "[HLS] Ace",
                "uid": "123456789",
                "role": "starter",
                **record,
            }
            for record in records
        ]
        self.database.get_player_detail_records.return_value = {
            "player": {
                "roster_profile_id": 7,
                "ign": "[HLS] Ace",
                "uid": "123456789",
                "role": "starter",
            },
            "records": records,
        }

        detail_response = await self.client.get(
            "/players/detail",
            params={"guild_id": 12345, "uid": "123456789"},
        )
        response = await self.client.get(
            "/players/detail-summary",
            params={"guild_id": 12345},
        )

        self.assertEqual(response.status_code, 200)
        detail_payload = detail_response.json()
        payload = response.json()
        player = payload["players"][0]
        manual_damage_average = (681 + 1113) / 2
        self.assertEqual(player["record_count"], 3)
        self.assertEqual(player["avg_damage"], manual_damage_average)
        self.assertEqual(player["avg_damage_count"], 2)
        self.assertEqual(player["avg_eliminations"], 5)
        self.assertEqual(player["avg_eliminations_count"], 2)
        self.assertEqual(
            detail_payload["aggregates"]["averages"]["damage"],
            manual_damage_average,
        )
        self.assertEqual(detail_payload["aggregates"]["averages"]["damage_count"], 2)
        self.assertEqual(payload["roster_average"]["avg_damage"], manual_damage_average)
        self.assertEqual(payload["roster_average"]["avg_damage_count"], 2)

    async def test_summary_includes_requested_average_fields_and_weighted_roster_rates(self):
        response = await self.client.get(
            "/players/detail-summary",
            params={"guild_id": 12345},
        )

        self.assertEqual(response.status_code, 200)
        player = response.json()["players"][0]
        for field in (
            "avg_eliminations", "avg_knock_outs", "avg_support_score",
            "avg_supplies_score", "avg_rescues", "avg_assists",
            "avg_health_restored", "avg_survival_time_seconds",
        ):
            self.assertIn(field, player)
            self.assertIn(f"{field}_count", player)
        roster_average = response.json()["roster_average"]
        self.assertAlmostEqual(roster_average["accuracy_pct"], 20.0)
        self.assertAlmostEqual(roster_average["headshot_rate_pct"], 50.0)

    async def test_roster_rates_pool_hits_and_shots_across_approved_players(self):
        first = detail_record(
            record_id=1,
            weapon_name="M416",
            distance=(1, 0, 0, 0),
            damage=500,
            eliminations=2,
            shots=10,
            head=1,
            body=1,
            arms=0,
            hands=0,
            feet=0,
        )
        second = detail_record(
            record_id=2,
            weapon_name="AKM",
            distance=(2, 0, 0, 0),
            damage=1000,
            eliminations=4,
            shots=100,
            head=10,
            body=40,
            arms=0,
            hands=0,
            feet=0,
        )
        self.database.get_approved_player_detail_records.return_value = [
            {
                "roster_profile_id": profile_id,
                "ign": ign,
                "uid": uid,
                "role": "starter",
                **record,
            }
            for profile_id, ign, uid, record in (
                (7, "Player One", "111111", first),
                (8, "Player Two", "222222", second),
            )
        ]

        response = await self.client.get(
            "/players/detail-summary",
            params={"guild_id": 12345},
        )

        roster_average = response.json()["roster_average"]
        self.assertAlmostEqual(roster_average["accuracy_pct"], 52 / 110 * 100)
        self.assertAlmostEqual(roster_average["headshot_rate_pct"], 11 / 52 * 100)
        self.assertEqual(roster_average["record_count"], 2)

    async def test_unknown_uid_does_not_expose_detail_records(self):
        self.database.get_player_detail_records.return_value = None
        response = await self.client.get(
            "/players/detail",
            params={"guild_id": 12345, "uid": "999999999"},
        )
        self.assertEqual(response.status_code, 404)


class PlayerDetailDatabaseRosterTest(unittest.TestCase):
    def test_comparison_source_excludes_pending_roster_profiles(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            database = Database(str(Path(temp_dir) / "detail-summary.db"))
            database.connect()
            try:
                pending = database.submit_roster_profile(
                    guild_id=12345,
                    discord_user_id=1,
                    discord_display_name="Pending",
                    uid="111111",
                    ign="Pending",
                )
                database.submit_roster_profile(
                    guild_id=12345,
                    discord_user_id=2,
                    discord_display_name="Approved",
                    uid="222222",
                    ign="Approved",
                )
                database.review_roster_profile(12345, 2, "approved")
                rows = database.get_approved_player_detail_records(12345)
                self.assertEqual([row["uid"] for row in rows], ["222222"])
                self.assertEqual(pending["status"], "pending")
            finally:
                database.close()


class PlayerDetailDuplicateUidIntegrationTest(unittest.IsolatedAsyncioTestCase):
    async def test_same_uid_records_across_roster_profiles_are_aggregated(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            database = Database(str(Path(temp_dir) / "duplicate-uid.db"))
            database.connect()
            try:
                profiles = []
                for discord_id, ign in ((11, "Player One"), (22, "Player One Alt")):
                    database.submit_roster_profile(
                        guild_id=98765,
                        discord_user_id=discord_id,
                        discord_display_name=ign,
                        uid="5805328473",
                        ign=ign,
                    )
                    database.review_roster_profile(98765, discord_id, "approved")
                    profiles.append(database.get_roster_profile(98765, discord_id))

                for index, (profile, damage) in enumerate(zip(
                    (profiles[0], profiles[0], profiles[1]),
                    (931.9, 681.0, 1078.9),
                )):
                    database.save_player_detail_stat({
                        "guild_id": 98765,
                        "roster_profile_id": profile["id"],
                        "image_hash": f"damage-{index}",
                        "uploaded_by": 123,
                        "weapon_name": "M416",
                        "damage": damage,
                    })

                with patch.object(dashboard, "db", database):
                    async with httpx.AsyncClient(
                        transport=httpx.ASGITransport(app=dashboard.app),
                        base_url="http://test",
                    ) as client:
                        detail_response = await client.get(
                            "/players/detail",
                            params={"guild_id": 98765, "uid": "5805328473"},
                        )
                        summary_response = await client.get(
                            "/players/detail-summary",
                            params={"guild_id": 98765},
                        )

                self.assertEqual(detail_response.status_code, 200)
                self.assertEqual(summary_response.status_code, 200)
                detail = detail_response.json()
                summary = summary_response.json()
                self.assertEqual(detail["record_count"], 3)
                self.assertAlmostEqual(
                    detail["aggregates"]["averages"]["damage"],
                    897.2666666667,
                )
                self.assertEqual(
                    detail["aggregates"]["averages"]["damage_count"],
                    3,
                )
                self.assertEqual(len(summary["players"]), 1)
                self.assertEqual(summary["players"][0]["record_count"], 3)
                self.assertAlmostEqual(summary["players"][0]["avg_damage"], 897.2666666667)
                self.assertEqual(summary["players"][0]["avg_damage_count"], 3)
            finally:
                database.close()
