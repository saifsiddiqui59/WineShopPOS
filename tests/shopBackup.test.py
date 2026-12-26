import gzip, os, sys, unittest
from datetime import date
from decimal import Decimal
os.environ.update(BACKUP_ENV="DEV", SUPABASE_ACCESS_TOKEN="x")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../scripts/ops"))
import shop_backup as b


class T(unittest.TestCase):
    def test_months_back_matches_postgres(self):
        self.assertEqual(b.months_back(date(2026, 12, 27), 2), date(2026, 10, 27))
        self.assertEqual(b.months_back(date(2027, 1, 5), 2), date(2026, 11, 5))
        self.assertEqual(b.months_back(date(2026, 4, 30), 2), date(2026, 2, 28))
        self.assertEqual(b.months_back(date(2027, 2, 10), 2), date(2026, 12, 10))

    def test_old_nightlies_removed_but_seven_always_stay(self):
        n = [f"prod/nightly/2026-11-{d:02d}.dump" for d in range(1, 31)]
        self.assertEqual(b.nightly_to_delete(n, date(2026, 12, 20)), n[:19])
        self.assertEqual(b.nightly_to_delete(n[:7], date(2027, 6, 1)), [])

    def test_log_figures(self):
        gz = gzip.compress(b'id,amount,payload\n1,10.50,"{""a"":\n1}"\n2,,x\n')
        self.assertEqual(b.log_figures(gz, "financial_journal_events"), (2, Decimal("10.50")))


unittest.main()
