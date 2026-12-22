import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { NAV_ITEMS } from '../../src/config/navigation.ts';
import { CAPABILITY_ACCESS_MATRIX } from '../../src/config/roles.ts';

test('CAPABILITY_ACCESS_MATRIX defines all 8 role-permission rows accurately', () => {
  assert.equal(CAPABILITY_ACCESS_MATRIX.length, 8);

  const byName = new Map(CAPABILITY_ACCESS_MATRIX.map((r) => [r.capability, r]));

  assert.deepEqual(byName.get('Surveillance & Maps (10 views)'), {
    capability: 'Surveillance & Maps (10 views)',
    admin: 'View',
    analyst: 'View',
    clinician: 'View',
    viewer: 'View',
  });
  assert.deepEqual(byName.get('Prediction History & Alerts'), {
    capability: 'Prediction History & Alerts',
    admin: 'Read + Write',
    analyst: 'Read + Write',
    clinician: 'Read + Write',
    viewer: 'Read-only',
  });
  assert.deepEqual(byName.get('Data Quality Audits'), {
    capability: 'Data Quality Audits',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Restricted',
    viewer: 'Restricted',
  });
  assert.deepEqual(byName.get('Reports & WHO GLASS Exports'), {
    capability: 'Reports & WHO GLASS Exports',
    admin: 'Export',
    analyst: 'Export',
    clinician: 'Export',
    viewer: 'Export',
  });
  assert.deepEqual(byName.get('Notification Routing & Admin'), {
    capability: 'Notification Routing & Admin',
    admin: 'Full',
    analyst: 'Restricted',
    clinician: 'Restricted',
    viewer: 'Restricted',
  });
});

test('NAV_ITEMS role sets enforce module visibility per role matrix', () => {
  const byPath = new Map(NAV_ITEMS.map((item) => [item.path, item.allowedRoles]));

  assert.deepEqual(byPath.get('/data-quality'), ['admin', 'analyst']);
  assert.deepEqual(byPath.get('/reports'), ['admin', 'analyst', 'clinician', 'viewer']);
  assert.deepEqual(byPath.get('/history'), ['admin', 'analyst', 'clinician', 'viewer']);
  assert.deepEqual(byPath.get('/alerts'), ['admin', 'analyst', 'clinician', 'viewer']);

  for (const p of ['/predict', '/cases', '/lab-queue', '/guidance', '/bulk-import', '/actions']) {
    assert.deepEqual(byPath.get(p), ['admin', 'analyst', 'clinician'], `Expected clinical+analyst on ${p}`);
  }

  for (const p of ['/role-routing', '/admin/users', '/admin/audit', '/admin/glass']) {
    assert.deepEqual(byPath.get(p), ['admin'], `Expected admin-only on ${p}`);
  }
});

test('App.tsx enforces ANALYST_AND_ADMIN on /data-quality route', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(
    appSource,
    /path="\/data-quality"[\s\S]*?allowedRoles=\{ANALYST_AND_ADMIN\}/,
    '/data-quality route must enforce ANALYST_AND_ADMIN'
  );
});
