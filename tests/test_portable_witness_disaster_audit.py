"""No network or production DB: synthetic tests for sealed offsite CWL receipts."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/verify_portable_witness_archive.py"
spec = importlib.util.spec_from_file_location("verify_origin", SCRIPT)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def schema(tables):
    return "\n".join("CREATE TABLE " + t + " (id uuid);"
                     for t in tables) + "\n"


def copy(tables, *, witness_rows=0):
    blocks = []
    for table in tables:
        columns = ("id,owner_user_id,source_clan_ids,source_clash_tags,"
                   "payload_sha256,snapshot_at,created_at"
                   if table.endswith("backup_witnesses") else "id")
        rows = ("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\t"
                "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb\t"
                "{cccccccc-cccc-4ccc-8ccc-cccccccccccc}\t"
                '[\"#P8Y2\"]\t' + "a" * 64 +
                "\t2026-11-22T01:00Z\t2026-11-22 01:00:00+00\n"
                if table.endswith("backup_witnesses") and witness_rows else "")
        blocks.append("COPY " + table + " (" + columns + ") FROM stdin;\n" +
                      rows + "\\.\n")
    return "".join(blocks)


class OffsiteOriginSafety(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.required = list(audit.REQUIRED)
        (self.root / "schema.sql").write_text("CREATE TABLE public.cwl_cloud_profiles (id uuid);\n")
        (self.root / "data.sql").write_text("COPY public.cwl_cloud_profiles (id) FROM stdin;\n\\.\n")
        (self.root / "auth-data.sql").write_text("COPY auth.users (id) FROM stdin;\n123\n\\.\n")
        (self.root / "private-schema.sql").write_text(schema(self.required))
        (self.root / "private-data.sql").write_text(copy(self.required))

    def test_full_fallback_keeps_private_schema_and_data(self):
        audit.capture(self.root)
        audit.prepare(self.root)
        self.assertIn("CREATE TABLE private.cwl_portable_backup_witnesses",
                      (self.root / "private-schema-local.sql").read_text())
        self.assertIn("COPY private.cwl_portable_backup_witnesses",
                      (self.root / "private-data-local.sql").read_text())
        self.assertEqual(audit.validated_manifest(self.root)[-1]["origin_witness_rows"], 0)
        with mock.patch.object(audit, "read_restored_rows", return_value=[]), \
             mock.patch.object(audit, "verify_private_rls", return_value=None):
            audit.verify_db(self.root)

    def test_restored_private_rlless_table_is_denied(self):
        audit.capture(self.root)
        audit.prepare(self.root)
        with mock.patch.object(audit, "read_restored_rows", return_value=[]), \
             mock.patch.object(audit, "verify_private_rls",
                               side_effect=audit.AuditError("RLS disabled")):
            with self.assertRaisesRegex(audit.AuditError, "RLS disabled"):
                audit.verify_db(self.root)

    def test_primary_contains_private_tables_no_double_import(self):
        (self.root / "schema.sql").write_text(schema(self.required))
        (self.root / "data.sql").write_text(copy(self.required))
        audit.capture(self.root)
        audit.prepare(self.root)
        self.assertNotIn("CREATE TABLE private.",
                         (self.root / "private-schema-local.sql").read_text())
        self.assertIn("COPY private.cwl_portable_backup_witnesses",
                      (self.root / "private-data-local.sql").read_text())
        self.assertNotIn("COPY private.",
                         (self.root / "data-local.sql").read_text())
        self.assertEqual(audit.validated_manifest(self.root)[-1]["schema_source"], "default")

    def test_missing_explicit_witness_copy_fails_closed_even_with_zero_rows(self):
        (self.root / "private-data.sql").write_text(copy(self.required[1:]))
        with self.assertRaisesRegex(audit.AuditError, "required zero-or-more"):
            audit.capture(self.root)

    def test_missing_private_schema_fails_closed(self):
        (self.root / "private-schema.sql").write_text(schema(self.required[:-1]))
        with self.assertRaisesRegex(audit.AuditError, "complete witness"):
            audit.capture(self.root)

    def test_truncated_copy_and_duplicate_sections_block_backup(self):
        (self.root / "private-data.sql").write_text(
            copy(self.required) + "COPY private.extra (id) FROM stdin;\n")
        with self.assertRaisesRegex(audit.AuditError, "Truncated"):
            audit.capture(self.root)
        (self.root / "private-data.sql").write_text(
            copy(self.required) + copy([self.required[0]]))
        with self.assertRaisesRegex(audit.AuditError, "Repeated"):
            audit.capture(self.root)

    def test_tampered_encrypted_manifest_or_private_data_refused(self):
        audit.capture(self.root)
        (self.root / "private-data.sql").write_text(copy(self.required, witness_rows=1))
        with self.assertRaisesRegex(audit.AuditError, "changed since encryption"):
            audit.prepare(self.root)

    def test_one_real_receipt_and_restored_comparison_detects_missing_row(self):
        (self.root / "private-data.sql").write_text(copy(self.required, witness_rows=1))
        audit.capture(self.root)
        audit.prepare(self.root)
        witness = "private.cwl_portable_backup_witnesses"
        expected = audit.validated_manifest(self.root)[-1]["tables"][witness]
        self.assertEqual(expected["rows"], 1)
        with mock.patch.object(audit, "read_restored_rows",
                               side_effect=lambda name, cols: []):
            with self.assertRaisesRegex(audit.AuditError, "Recovered private table rows differ"):
                audit.verify_db(self.root)

    def test_private_schema_partial_primary_fails_instead_of_unsafe_merge(self):
        (self.root / "schema.sql").write_text(schema(self.required[:1]))
        with self.assertRaisesRegex(audit.AuditError, "Partial private schema"):
            audit.capture(self.root)

    def test_primary_and_explicit_data_reconcile_without_double_inserting(self):
        (self.root / "schema.sql").write_text(schema(self.required))
        (self.root / "data.sql").write_text(copy(self.required[:2]))
        audit.capture(self.root)
        audit.prepare(self.root)
        # All five original/private rows are replayed from the later
        # independently sealed explicit dump; the earlier copies are removed.
        canonical = (self.root / "private-data-local.sql").read_text()
        older = (self.root / "data-local.sql").read_text()
        for table in self.required:
            self.assertIn("COPY " + table, canonical)
            self.assertNotIn("COPY " + table, older)

    def test_later_private_receipt_wins_over_older_default_copy(self):
        (self.root / "schema.sql").write_text(schema(self.required))
        (self.root / "data.sql").write_text(copy(self.required))
        (self.root / "private-data.sql").write_text(
            copy(self.required, witness_rows=1))
        audit.capture(self.root)
        audit.prepare(self.root)
        self.assertEqual(audit.validated_manifest(self.root)[-1]
                         ["origin_witness_rows"], 1)
        self.assertIn("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                      (self.root / "private-data-local.sql").read_text())
        self.assertNotIn("COPY private.",
                         (self.root / "data-local.sql").read_text())


    def install_package6(self):
        private = list(audit.PACKAGE6_PRIVATE)
        (self.root / audit.CATALOG).write_text("5\n")
        (self.root / "private-schema.sql").write_text(schema(self.required + private))
        def block(table, rows=""):
            columns = sorted(audit.PACKAGE6_COLUMNS[table])
            return "COPY " + table + " (" + ",".join(columns) + ") FROM stdin;\n" + rows + "\\.\n"
        # Synthetic COPY rows; real SQL serialization is independently tested.
        extra = "".join(block(t, "f\tt\n" if t in private[2:] else "") for t in private)
        (self.root / "private-data.sql").write_text(copy(self.required) + extra)
        (self.root / "schema.sql").write_text(schema([audit.ARCHIVE_TABLE]))
        (self.root / "data.sql").write_text(block(audit.ARCHIVE_TABLE, "fixture\n"))

    def test_package6_all_rows_sealed_and_restored(self):
        self.install_package6()
        audit.capture(self.root)
        audit.prepare(self.root)
        manifest = audit.validated_manifest(self.root)[-1]
        self.assertEqual(manifest["package6"]["archive"]["rows"], 1)
        def restored(table, columns):
            source = "data.sql" if table == audit.ARCHIVE_TABLE else "private-data.sql"
            return audit.copy_sections(self.root / source)[table]["rows"]
        with mock.patch.object(audit, "read_restored_rows", side_effect=restored), \
             mock.patch.object(audit, "verify_private_rls"), \
             mock.patch.object(audit, "verify_package6_rls") as grants:
            audit.verify_db(self.root)
            self.assertEqual(grants.call_count, 5)
        with mock.patch.object(audit, "read_restored_rows",
                               side_effect=lambda t, c: [] if t == audit.ARCHIVE_TABLE else restored(t, c)), \
             mock.patch.object(audit, "verify_private_rls"):
            with self.assertRaisesRegex(audit.AuditError, "Recovered normal war archive differs"):
                audit.verify_db(self.root)

    def test_package6_missing_archive_or_private_projection_fails(self):
        self.install_package6()
        path = self.root / "data.sql"
        original = path.read_text()
        path.write_text("SELECT 1;\n")
        with self.assertRaisesRegex(audit.AuditError, "archive schema or COPY missing"):
            audit.capture(self.root)
        path.write_text(original.replace("report,", ""))
        with self.assertRaisesRegex(audit.AuditError, "incomplete COPY projection"):
            audit.capture(self.root)
        path.write_text(original)
        path = self.root / "private-data.sql"
        path.write_text(copy(self.required))
        with self.assertRaisesRegex(audit.AuditError, "Explicit private dump silently omitted a private database table"):
            audit.capture(self.root)

    def test_source_catalog_prevents_silent_complete_package_omission(self):
        (self.root / audit.CATALOG).write_text("5\n")
        with self.assertRaisesRegex(audit.AuditError, "private recovery schema or COPY missing"):
            audit.capture(self.root)
        (self.root / audit.CATALOG).write_text("3\n")
        with self.assertRaisesRegex(audit.AuditError, "catalog is incomplete"):
            audit.capture(self.root)
        (self.root / audit.CATALOG).write_text("0\n")
        audit.capture(self.root)
        audit.prepare(self.root)
        self.assertNotIn("package6", audit.validated_manifest(self.root)[-1])


    def install_grind(self, *, rows=True):
        # Install independently of the five-table archive/backup family.
        (self.root / audit.GRIND_CATALOG).write_text("3\n")
        (self.root / "private-schema.sql").write_text(schema(self.required + [audit.GRIND_RELEASE]))
        def block(table, content=""):
            return "COPY " + table + " (" + ",".join(sorted(audit.GRIND_COLUMNS[table])) + ") FROM stdin;\n" + content + "\\.\n"
        (self.root / "private-data.sql").write_text(copy(self.required) + block(audit.GRIND_RELEASE, "f\tf\tt\n"))
        (self.root / "schema.sql").write_text(schema(list(audit.GRIND_PUBLIC)))
        (self.root / "data.sql").write_text("".join(block(t, "fixture\n" if rows else "") for t in audit.GRIND_PUBLIC))

    def test_grind_ledger_sealed_and_restored_including_empty_tables(self):
        for rows in (False, True):
            self.install_grind(rows=rows)
            audit.capture(self.root)
            audit.prepare(self.root)
            manifest = audit.validated_manifest(self.root)[-1]
            self.assertNotIn("package6", manifest)
            self.assertEqual(set(manifest["grind"]["public_tables"]), set(audit.GRIND_PUBLIC))
            self.assertTrue(all(x["rows"] == int(rows) for x in manifest["grind"]["public_tables"].values()))
            def restored(table, columns):
                source = "data.sql" if table in audit.GRIND_PUBLIC else "private-data.sql"
                return audit.copy_sections(self.root / source)[table]["rows"]
            with mock.patch.object(audit, "read_restored_rows", side_effect=restored), \
                 mock.patch.object(audit, "verify_private_rls"), \
                 mock.patch.object(audit, "verify_package6_rls") as grants:
                audit.verify_db(self.root)
                self.assertEqual({c.args[0] for c in grants.call_args_list}, set(audit.GRIND_COLUMNS))
            with mock.patch.object(audit, "read_restored_rows",
                                   side_effect=lambda t, c: ["altered"] if t == audit.GRIND_PUBLIC[1] else restored(t, c)), \
                 mock.patch.object(audit, "verify_private_rls"):
                with self.assertRaisesRegex(audit.AuditError, "Recovered Grind ledger differs"):
                    audit.verify_db(self.root)

    def test_grind_partial_install_and_complete_omission_fail(self):
        (self.root / audit.GRIND_CATALOG).write_text("3\n")
        with self.assertRaisesRegex(audit.AuditError, "Grind release schema or COPY missing"):
            audit.capture(self.root)
        (self.root / audit.GRIND_CATALOG).write_text("2\n")
        with self.assertRaisesRegex(audit.AuditError, "Grind ledger catalog is incomplete"):
            audit.capture(self.root)
        self.install_grind()
        p = self.root / "data.sql"
        original = p.read_text()
        p.write_text(original.replace("amount,", ""))
        with self.assertRaisesRegex(audit.AuditError, "Grind incomplete COPY projection"):
            audit.capture(self.root)
        p.write_text(original.split("COPY " + audit.GRIND_PUBLIC[1])[0])
        with self.assertRaisesRegex(audit.AuditError, "Grind checkpoint or event schema or COPY missing"):
            audit.capture(self.root)
        p.write_text(original)
        (self.root / audit.GRIND_CATALOG).write_text("0\n")
        with self.assertRaisesRegex(audit.AuditError, "Grind ledger dump does not match"):
            audit.capture(self.root)
        (self.root / audit.GRIND_CATALOG).unlink()
        with self.assertRaisesRegex(audit.AuditError, "Grind ledger dump does not match"):
            audit.capture(self.root)

    def test_grind_sealed_data_and_release_tampering_detected(self):
        self.install_grind()
        audit.capture(self.root)
        p = self.root / "data.sql"
        original = p.read_text()
        p.write_text(original.replace("fixture", "changed"))
        with self.assertRaisesRegex(audit.AuditError, "changed since encryption"):
            audit.prepare(self.root)
        p.write_text(original)
        private = self.root / "private-data.sql"
        private.write_text(private.read_text().replace("f\tf\tt\n", ""))
        with self.assertRaisesRegex(audit.AuditError, "Grind release singleton missing"):
            audit.capture(self.root)


if __name__ == "__main__":
    unittest.main()
