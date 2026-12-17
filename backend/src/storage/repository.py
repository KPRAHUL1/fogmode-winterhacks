"""Repository abstraction over Amazon DynamoDB/SNS and local JSON persistence."""

from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _to_dynamo(obj: Any) -> Any:
    """Convert floats recursively into Decimals for DynamoDB compatibility."""
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: _to_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_dynamo(v) for v in obj]
    return obj


def _from_dynamo(obj: Any) -> Any:
    """Convert Decimals recursively into floats/ints for JSON serialization."""
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, dict):
        return {k: _from_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_from_dynamo(v) for v in obj]
    return obj


class LocalJsonRepository:
    """Thread-safe local persistence mirroring DynamoDB + SNS for offline/SAM-free dev."""

    def __init__(self, state_path: str | None = None) -> None:
        default_path = Path(__file__).resolve().parents[2] / ".local_state.json"
        self.state_path = Path(state_path or os.getenv("LOCAL_STATE_PATH", str(default_path)))
        self._lock = threading.Lock()
        self._ensure_file()

    def _ensure_file(self) -> None:
        if not self.state_path.exists():
            self._write_raw({"trips": {}, "telemetry": {}, "alerts": [], "eventbridge_ticks": []})

    def _read_raw(self) -> dict[str, Any]:
        with self._lock:
            if not self.state_path.exists():
                return {"trips": {}, "telemetry": {}, "alerts": [], "eventbridge_ticks": []}
            return json.loads(self.state_path.read_text(encoding="utf-8"))

    def _write_raw(self, data: dict[str, Any]) -> None:
        with self._lock:
            self.state_path.parent.mkdir(parents=True, exist_ok=True)
            self.state_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def save_trip(self, trip: dict[str, Any]) -> dict[str, Any]:
        data = self._read_raw()
        trip_copy = dict(trip)
        trip_copy.setdefault("trip_id", f"trip-{uuid.uuid4().hex[:8]}")
        trip_copy.setdefault("status", "ACTIVE")
        trip_copy.setdefault("created_at", _utc_now_iso())
        trip_copy["updated_at"] = _utc_now_iso()
        data["trips"][trip_copy["trip_id"]] = trip_copy
        self._write_raw(data)
        return trip_copy

    def get_trip(self, trip_id: str) -> dict[str, Any] | None:
        data = self._read_raw()
        return data["trips"].get(trip_id)

    def list_trips(self, status: str | None = None) -> list[dict[str, Any]]:
        data = self._read_raw()
        trips = list(data["trips"].values())
        if status:
            trips = [t for t in trips if t.get("status") == status]
        trips.sort(key=lambda t: t.get("updated_at", ""), reverse=True)
        return trips

    def delete_trip(self, trip_id: str) -> bool:
        data = self._read_raw()
        if trip_id in data["trips"]:
            del data["trips"][trip_id]
            self._write_raw(data)
            return True
        return False

    def upsert_telemetry(self, train_number: str, payload: dict[str, Any]) -> dict[str, Any]:
        data = self._read_raw()
        record = {
            "train_number": str(train_number),
            "reported_delay_min": float(payload.get("reported_delay_min", 0)),
            "minutes_since_update": float(payload.get("minutes_since_update", 5)),
            "fog_severity": float(payload.get("fog_severity", 0.5)),
            "signal_quality": str(payload.get("signal_quality", "good")),
            "last_station": str(payload.get("last_station", "En route")),
            "updated_at": _utc_now_iso(),
        }
        data["telemetry"][str(train_number)] = record
        self._write_raw(data)
        return record

    def get_telemetry(self, train_number: str) -> dict[str, Any] | None:
        data = self._read_raw()
        return data["telemetry"].get(str(train_number))

    def record_alert(self, alert: dict[str, Any]) -> dict[str, Any]:
        data = self._read_raw()
        record = dict(alert)
        record.setdefault("alert_id", f"sns-{uuid.uuid4().hex[:8]}")
        record.setdefault("created_at", _utc_now_iso())
        record.setdefault("sns_status", "LOCAL_SIMULATED_PUBLISH")
        data["alerts"].insert(0, record)
        data["alerts"] = data["alerts"][:100]
        self._write_raw(data)
        return record

    def list_alerts(self, trip_id: str | None = None, limit: int = 30) -> list[dict[str, Any]]:
        data = self._read_raw()
        alerts = data["alerts"]
        if trip_id:
            alerts = [a for a in alerts if a.get("trip_id") == trip_id]
        return alerts[:limit]

    def record_tick(self, summary: dict[str, Any]) -> None:
        data = self._read_raw()
        ticks = data.setdefault("eventbridge_ticks", [])
        ticks.insert(0, summary)
        data["eventbridge_ticks"] = ticks[:25]
        self._write_raw(data)

    def list_ticks(self, limit: int = 10) -> list[dict[str, Any]]:
        data = self._read_raw()
        return data.get("eventbridge_ticks", [])[:limit]

    def publish_sns(self, subject: str, message: str, attributes: dict[str, Any]) -> dict[str, Any]:
        return {
            "mode": "local_sns_simulator",
            "topic_arn": os.getenv("ALERTS_TOPIC_ARN", "arn:aws:sns:ap-south-1:local:FogModeAlertsTopic"),
            "subject": subject,
            "message": message,
            "attributes": attributes,
            "message_id": f"local-msg-{uuid.uuid4().hex[:8]}",
        }

    def subscribe_email(self, email: str) -> dict[str, Any]:
        data = self._read_raw()
        subs = data.setdefault("subscribers", [])
        clean = email.strip().lower()
        existing = next((s for s in subs if s["email"] == clean), None)
        if existing:
            return existing
        record = {
            "email": clean,
            "protocol": "email",
            "status": "LOCAL_SIMULATED_SUBSCRIBED",
            "subscription_arn": f"arn:aws:sns:ap-south-1:local:FogModeAlertsTopic:{uuid.uuid4().hex[:8]}",
            "created_at": _utc_now_iso(),
        }
        subs.append(record)
        self._write_raw(data)
        return record

    def list_subscribers(self) -> list[dict[str, Any]]:
        data = self._read_raw()
        return data.get("subscribers", [])

    def get_inspector_snapshot(self) -> dict[str, Any]:
        data = self._read_raw()
        return {
            "storage_backend": "local_dynamodb_simulator",
            "tables": {
                "FogModeTrips": len(data.get("trips", {})),
                "FogModeTelemetry": len(data.get("telemetry", {})),
                "FogModeAlerts": len(data.get("alerts", [])),
            },
            "sns": {
                "topic_arn": os.getenv("ALERTS_TOPIC_ARN", "arn:aws:sns:ap-south-1:local:FogModeAlertsTopic"),
                "subscribers": data.get("subscribers", []),
            },
            "eventbridge": {
                "rule_name": "FogModeScheduledRiskEvaluation",
                "schedule_expression": "rate(5 minutes)",
                "recent_ticks": data.get("eventbridge_ticks", [])[:6],
            },
        }


class DynamoRepository:
    """Production AWS DynamoDB + Amazon SNS persistence."""

    def __init__(self) -> None:
        region = os.getenv("AWS_REGION", "ap-south-1")
        endpoint = os.getenv("AWS_ENDPOINT_URL")
        ddb = boto3.resource("dynamodb", region_name=region, endpoint_url=endpoint)
        self.sns = boto3.client("sns", region_name=region, endpoint_url=endpoint)
        self.trips_table = ddb.Table(os.environ["TRIPS_TABLE"])
        self.telemetry_table = ddb.Table(os.environ["TELEMETRY_TABLE"])
        self.alerts_table = ddb.Table(os.environ["ALERTS_TABLE"])
        self.topic_arn = os.getenv("ALERTS_TOPIC_ARN", "")

    def save_trip(self, trip: dict[str, Any]) -> dict[str, Any]:
        trip_copy = dict(trip)
        trip_copy.setdefault("trip_id", f"trip-{uuid.uuid4().hex[:8]}")
        trip_copy.setdefault("status", "ACTIVE")
        trip_copy.setdefault("created_at", _utc_now_iso())
        trip_copy["updated_at"] = _utc_now_iso()
        self.trips_table.put_item(Item=_to_dynamo(trip_copy))
        return trip_copy

    def get_trip(self, trip_id: str) -> dict[str, Any] | None:
        resp = self.trips_table.get_item(Key={"trip_id": trip_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def list_trips(self, status: str | None = None) -> list[dict[str, Any]]:
        if status:
            resp = self.trips_table.query(
                IndexName="status-index",
                KeyConditionExpression=Key("status").eq(status),
            )
            items = resp.get("Items", [])
        else:
            resp = self.trips_table.scan()
            items = resp.get("Items", [])
        parsed = [_from_dynamo(i) for i in items]
        parsed.sort(key=lambda t: t.get("updated_at", ""), reverse=True)
        return parsed

    def delete_trip(self, trip_id: str) -> bool:
        self.trips_table.delete_item(Key={"trip_id": trip_id})
        return True

    def upsert_telemetry(self, train_number: str, payload: dict[str, Any]) -> dict[str, Any]:
        record = {
            "train_number": str(train_number),
            "reported_delay_min": float(payload.get("reported_delay_min", 0)),
            "minutes_since_update": float(payload.get("minutes_since_update", 5)),
            "fog_severity": float(payload.get("fog_severity", 0.5)),
            "signal_quality": str(payload.get("signal_quality", "good")),
            "last_station": str(payload.get("last_station", "En route")),
            "updated_at": _utc_now_iso(),
        }
        self.telemetry_table.put_item(Item=_to_dynamo(record))
        return record

    def get_telemetry(self, train_number: str) -> dict[str, Any] | None:
        resp = self.telemetry_table.get_item(Key={"train_number": str(train_number)})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def record_alert(self, alert: dict[str, Any]) -> dict[str, Any]:
        record = dict(alert)
        record.setdefault("alert_id", f"sns-{uuid.uuid4().hex[:8]}")
        record.setdefault("created_at", _utc_now_iso())
        self.alerts_table.put_item(Item=_to_dynamo(record))
        return record

    def list_alerts(self, trip_id: str | None = None, limit: int = 30) -> list[dict[str, Any]]:
        if trip_id:
            resp = self.alerts_table.query(
                IndexName="trip-index",
                KeyConditionExpression=Key("trip_id").eq(trip_id),
                ScanIndexForward=False,
                Limit=limit,
            )
            items = resp.get("Items", [])
        else:
            resp = self.alerts_table.scan(Limit=limit)
            items = resp.get("Items", [])
        parsed = [_from_dynamo(i) for i in items]
        parsed.sort(key=lambda a: a.get("created_at", ""), reverse=True)
        return parsed[:limit]

    def record_tick(self, summary: dict[str, Any]) -> None:
        # In AWS mode, EventBridge invocation metrics/logs live in CloudWatch.
        return None

    def list_ticks(self, limit: int = 10) -> list[dict[str, Any]]:
        return []

    def publish_sns(self, subject: str, message: str, attributes: dict[str, Any]) -> dict[str, Any]:
        if not self.topic_arn:
            return {"mode": "sns_unconfigured", "subject": subject}
        resp = self.sns.publish(
            TopicArn=self.topic_arn,
            Subject=subject[:100],
            Message=message,
            MessageAttributes={
                k: {"DataType": "String", "StringValue": str(v)}
                for k, v in attributes.items()
            },
        )
        return {
            "mode": "aws_sns",
            "topic_arn": self.topic_arn,
            "message_id": resp.get("MessageId"),
            "subject": subject,
        }

    def subscribe_email(self, email: str) -> dict[str, Any]:
        clean = email.strip().lower()
        if not self.topic_arn:
            return {"email": clean, "status": "sns_unconfigured"}
        resp = self.sns.subscribe(TopicArn=self.topic_arn, Protocol="email", Endpoint=clean)
        return {
            "email": clean,
            "protocol": "email",
            "status": "PENDING_CONFIRMATION",
            "subscription_arn": resp.get("SubscriptionArn", "pending confirmation"),
        }

    def list_subscribers(self) -> list[dict[str, Any]]:
        if not self.topic_arn:
            return []
        resp = self.sns.list_subscriptions_by_topic(TopicArn=self.topic_arn)
        return [
            {
                "email": s.get("Endpoint"),
                "protocol": s.get("Protocol"),
                "status": "CONFIRMED" if str(s.get("SubscriptionArn", "")).startswith("arn:") else "PENDING_CONFIRMATION",
                "subscription_arn": s.get("SubscriptionArn"),
            }
            for s in resp.get("Subscriptions", [])
        ]

    def get_inspector_snapshot(self) -> dict[str, Any]:
        return {
            "storage_backend": "dynamodb",
            "tables": {
                "FogModeTrips": len(self.list_trips()),
                "FogModeTelemetry": "live-dynamodb",
                "FogModeAlerts": len(self.list_alerts(limit=100)),
            },
            "sns": {
                "topic_arn": self.topic_arn,
                "subscribers": self.list_subscribers(),
            },
            "eventbridge": {
                "rule_name": "FogModeScheduledRiskEvaluation",
                "schedule_expression": "rate(5 minutes)",
                "recent_ticks": [],
            },
        }


def get_repository() -> LocalJsonRepository | DynamoRepository:
    """Return configured repository backend (local JSON by default, DynamoDB on AWS)."""
    backend = os.getenv("STORAGE_BACKEND", "local").lower()
    if backend == "dynamodb" and os.getenv("TRIPS_TABLE"):
        return DynamoRepository()
    return LocalJsonRepository()
