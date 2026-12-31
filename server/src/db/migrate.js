import { legacyCategory } from '../utils/serviceCategory.js'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadEnv } from '../config/env.js'
import { createDatabase } from './index.js'

function loadMigrationSql() {
  const migrationDir = new URL('./migrations/', import.meta.url)
  return readdirSync(migrationDir)
    .filter((file) => file.endsWith('.sql'))
    .sort((left, right) => left.localeCompare(right))
    .map((file) => readFileSync(new URL(file, migrationDir), 'utf8'))
    .join('\n')
}

export function migrate(db) {
  db.exec(loadMigrationSql())
  db.transaction(() => {
    addColumnIfMissing(db, 'services', 'revision', 'INTEGER NOT NULL DEFAULT 0')
    if (columnExists(db, 'services', 'category')) return
    addColumnIfMissing(db, 'services', 'category',
      "TEXT NOT NULL DEFAULT 'bath' CHECK(category IN ('bath','beauty','health','boarding'))")
    const assign = db.prepare('UPDATE services SET category = ? WHERE id = ?')
    for (const row of db.prepare('SELECT id,title,subtitle,highlights_json FROM services').all()) {
      const highlights = JSON.parse(row.highlights_json)
      assign.run(legacyCategory({ ...row, highlights: Array.isArray(highlights) ? highlights : [] }), row.id)
    }
  }).immediate()
  db.exec('CREATE INDEX IF NOT EXISTS services_category ON services(status, category, id)')
  addColumnIfMissing(db, 'products', 'revision', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'users', 'profile_revision', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'addresses', 'revision', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'pets', 'archived', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'pets', 'revision', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'pets', 'weight_date', "TEXT NOT NULL DEFAULT ''")
  addColumnIfMissing(db, 'stores', 'pickup_enabled', 'INTEGER NOT NULL DEFAULT 0 CHECK(pickup_enabled IN (0,1))')
  addColumnIfMissing(db, 'stores', 'revision', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'time_slots', 'revision', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'booking_waitlist', 'close_reason', "TEXT NOT NULL DEFAULT ''")
  ensureOrderPricingColumns(db)
  for (const column of ['carrier', 'tracking_no', 'shipped_at', 'received_at']) {
    addColumnIfMissing(db, 'orders', column, "TEXT NOT NULL DEFAULT ''")
  }
  ensureCouponCampaignTargetColumns(db)
  addColumnIfMissing(db, 'coupon_campaigns', 'self_claim', 'INTEGER NOT NULL DEFAULT 0 CHECK(self_claim IN (0,1))')
  ensureBookingPricingColumns(db)
  addColumnIfMissing(db, 'bookings', 'start_snapshot', "TEXT NOT NULL DEFAULT ''")
  addColumnIfMissing(db, 'bookings', 'duration_snapshot', 'INTEGER NOT NULL DEFAULT 0')
}

function columnExists(db, tableName, columnName) {
  return db.prepare(`PRAGMA table_info(${tableName})`).all().some((column) => column.name === columnName)
}

function addColumnIfMissing(db, tableName, columnName, definition) {
  if (columnExists(db, tableName, columnName)) {
    return
  }

  db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`)
}

function ensureOrderPricingColumns(db) {
  addColumnIfMissing(db, 'orders', 'subtotal_amount', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'orders', 'shipping_fee', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'orders', 'discount_amount', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'orders', 'payable_amount', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'orders', 'coupon_id', "TEXT NOT NULL DEFAULT ''")
  addColumnIfMissing(db, 'orders', 'coupon_name_snapshot', "TEXT NOT NULL DEFAULT ''")
}

function ensureCouponCampaignTargetColumns(db) {
  addColumnIfMissing(db, 'coupon_campaigns', 'target_type', "TEXT NOT NULL DEFAULT 'product'")
}

function ensureBookingPricingColumns(db) {
  addColumnIfMissing(db, 'bookings', 'subtotal_amount', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'bookings', 'discount_amount', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'bookings', 'payable_amount', 'INTEGER NOT NULL DEFAULT 0')
  addColumnIfMissing(db, 'bookings', 'coupon_id', "TEXT NOT NULL DEFAULT ''")
  addColumnIfMissing(db, 'bookings', 'coupon_name_snapshot', "TEXT NOT NULL DEFAULT ''")
}

function runCli() {
  const config = loadEnv()
  const db = createDatabase(config.dbPath)

  try {
    migrate(db)
    console.log(`Migrated database at ${config.dbPath}`)
  } finally {
    db.close()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli()
}
