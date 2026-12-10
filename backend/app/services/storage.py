"""Almacenamiento de ficheros: local (desarrollo) o compatible S3 (MinIO, AWS, etc.)."""
from __future__ import annotations

import hashlib
import os
import uuid
from pathlib import Path

from app.core.config import get_settings


class Storage:
    def __init__(self):
        self.s = get_settings()
        self._s3 = None
        if self.s.storage_backend == "s3":
            import boto3
            from botocore.config import Config

            self._s3 = boto3.client(
                "s3",
                endpoint_url=self.s.s3_endpoint_url or None,
                aws_access_key_id=self.s.s3_access_key or None,
                aws_secret_access_key=self.s.s3_secret_key or None,
                region_name=self.s.s3_region,
                config=Config(s3={"addressing_style": "path"}) if self.s.s3_force_path_style else None,
            )

    def put(self, data: bytes, filename: str, content_type: str, prefix: str = "uploads") -> tuple[str, str]:
        sha = hashlib.sha256(data).hexdigest()
        ext = Path(filename).suffix.lower()[:10]
        key = f"{prefix}/{sha[:2]}/{uuid.uuid4().hex}{ext}"
        if self._s3:
            extra = {"ServerSideEncryption": self.s.s3_server_side_encryption} if self.s.s3_server_side_encryption else {}
            self._s3.put_object(Bucket=self.s.s3_bucket, Key=key, Body=data, ContentType=content_type, **extra)
        else:
            p = Path(self.s.storage_local_path) / key
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            os.chmod(p, 0o600)
        return key, sha

    def get(self, key: str) -> bytes:
        if self._s3:
            return self._s3.get_object(Bucket=self.s.s3_bucket, Key=key)["Body"].read()
        return (Path(self.s.storage_local_path) / key).read_bytes()

    def delete(self, key: str) -> None:
        if self._s3:
            self._s3.delete_object(Bucket=self.s.s3_bucket, Key=key)
        else:
            p = Path(self.s.storage_local_path) / key
            if p.exists():
                p.unlink()

    def usage_bytes(self) -> int | None:
        if self._s3:
            return None
        root = Path(self.s.storage_local_path)
        return sum(f.stat().st_size for f in root.rglob("*") if f.is_file()) if root.exists() else 0


def get_storage() -> Storage:
    return Storage()
