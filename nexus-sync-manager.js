/* NEXUS SYNC — orchestration layer.
 * Explicit operations only: no background upload, merge, or overwrite.
 * The cloud receives encrypted envelopes, never app snapshots or passphrases.
 */
(() => {
  'use strict';

  function dependencies() {
    const profile = window.NEXUS_PROFILE_STORE;
    const crypto = window.NEXUS_SYNC_CRYPTO;
    const cloud = window.NEXUS_SYNC_CLOUD;
    if (!profile?.isUnlocked || !profile.getSnapshot || !profile.replaceSnapshot) {
      throw new Error('Abre primero tu perfil local de NEXUS HUB.');
    }
    if (!crypto?.encryptSnapshot || !crypto?.decryptSnapshot) {
      throw new Error('El módulo de cifrado de NEXUS SYNC no está disponible.');
    }
    if (!cloud?.readEnvelope || !cloud?.createEnvelope || !cloud?.updateEnvelope) {
      throw new Error('El transporte de NEXUS SYNC no está disponible.');
    }
    return { profile, crypto, cloud };
  }

  async function getCloudStatus() {
    const { cloud } = dependencies();
    const record = await cloud.readEnvelope();
    return record
      ? { hasCopy: true, revision: record.revision, updatedAt: record.updated_at || null }
      : { hasCopy: false, revision: 0, updatedAt: null };
  }

  async function createCloudCopy(passphrase) {
    const { profile, crypto, cloud } = dependencies();
    const existing = await cloud.readEnvelope();
    if (existing) {
      throw new Error('Ya existe una copia en la nube. Descárgala o revísala antes de hacer cambios.');
    }
    const snapshot = await profile.getSnapshot();
    const envelope = await crypto.encryptSnapshot(snapshot, passphrase);
    return cloud.createEnvelope(envelope);
  }

  async function downloadCloudCopy(passphrase) {
    const { crypto, cloud } = dependencies();
    const record = await cloud.readEnvelope();
    if (!record) throw new Error('Todavía no existe una copia en la nube.');
    const snapshot = await crypto.decryptSnapshot(record.envelope, passphrase);
    return {
      snapshot,
      revision: record.revision,
      updatedAt: record.updated_at || null
    };
  }

  // Call restoreCloudCopy only after the user has explicitly confirmed replacement.
  async function restoreCloudCopy(passphrase) {
    const { profile } = dependencies();
    const copy = await downloadCloudCopy(passphrase);
    await profile.replaceSnapshot(copy.snapshot);
    return { revision: copy.revision, updatedAt: copy.updatedAt };
  }

  async function updateCloudCopy(passphrase, expectedRevision) {
    const { profile, crypto, cloud } = dependencies();
    const record = await cloud.readEnvelope();
    if (!record) throw new Error('No existe una copia en la nube que se pueda actualizar.');
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1 ||
        record.revision !== expectedRevision) {
      throw new Error('CONFLICT: la copia de la nube ha cambiado. Descárgala y compara antes de guardar.');
    }
    const snapshot = await profile.getSnapshot();
    const envelope = await crypto.encryptSnapshot(snapshot, passphrase, record.envelope.salt);
    return cloud.updateEnvelope(envelope, expectedRevision);
  }

  window.NEXUS_SYNC_MANAGER = Object.freeze({
    version: 1,
    getCloudStatus,
    createCloudCopy,
    downloadCloudCopy,
    restoreCloudCopy,
    updateCloudCopy
  });
})();
