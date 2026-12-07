// Protects the library from being wiped: asks the browser for persistent storage
// and tracks backup status for the reminder banner.

import * as db from './db.js';
import { daysSince } from './format.js';

export const BACKUP_REMINDER_DAYS = 7;

export async function isStoragePersistent() {
  return Boolean(await navigator.storage?.persisted?.());
}

export async function ensurePersistentStorage() {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function getStorageEstimate() {
  return (await navigator.storage?.estimate?.()) || { usage: 0, quota: 0 };
}

export async function getBackupStatus() {
  const [lastBackupAt, lastChangeAt, snoozeUntil] = await Promise.all([
    db.getKv('lastBackupAt'),
    db.getKv('lastChangeAt'),
    db.getKv('backupSnoozeUntil'),
  ]);
  const hasUnsavedChanges = Boolean(lastChangeAt && (!lastBackupAt || lastChangeAt > lastBackupAt));
  const isDue = hasUnsavedChanges
    && daysSince(lastBackupAt) >= BACKUP_REMINDER_DAYS
    && (!snoozeUntil || Date.now() > snoozeUntil);
  return { lastBackupAt, lastChangeAt, hasUnsavedChanges, isDue };
}

export const snoozeBackupReminder = () => db.setKv('backupSnoozeUntil', Date.now() + 86_400_000);
export const markBackupDone = () => db.setKv('lastBackupAt', Date.now());
