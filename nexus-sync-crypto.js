/* NEXUS SYNC — client-side encryption primitives.
 * This module never stores or transmits the encryption passphrase.
 * The caller must send ONLY the returned envelope to the backend.
 */
(() => {
  'use strict';

  const VERSION = 1;
  const KDF_ITERATIONS = 310000;
  const SALT_BYTES = 16;
  const IV_BYTES = 12;
  const AAD = new TextEncoder().encode('NEXUS-HUB-SYNC:v1');
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const toBase64 = bytes => {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };

  const fromBase64 = value => {
    if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      throw new Error('El paquete cifrado contiene datos no válidos.');
    }
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  };

  async function deriveEncryptionKey(passphrase, salt) {
    if (typeof passphrase !== 'string' || passphrase.length < 12) {
      throw new Error('La clave de cifrado debe tener al menos 12 caracteres.');
    }
    if (!(salt instanceof Uint8Array) || salt.length !== SALT_BYTES) {
      throw new Error('La sal de cifrado no es válida.');
    }
    if (!globalThis.crypto?.subtle) {
      throw new Error('Este navegador no admite Web Crypto. Usa una versión actualizada mediante HTTPS.');
    }

    const material = await crypto.subtle.importKey(
      'raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: KDF_ITERATIONS, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptSnapshot(snapshot, passphrase, existingSalt) {
    const salt = existingSalt ? fromBase64(existingSalt) : crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    if (salt.length !== SALT_BYTES) throw new Error('La sal de cifrado no tiene el tamaño esperado.');

    const key = await deriveEncryptionKey(passphrase, salt);
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const serialized = JSON.stringify(snapshot);
    if (typeof serialized !== 'string') throw new Error('No se han podido preparar los datos para cifrarlos.');

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 },
      key,
      encoder.encode(serialized)
    );

    return Object.freeze({
      version: VERSION,
      algorithm: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA-256',
      iterations: KDF_ITERATIONS,
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext))
    });
  }

  async function decryptSnapshot(envelope, passphrase) {
    if (!envelope || envelope.version !== VERSION ||
        envelope.algorithm !== 'AES-GCM-256' ||
        envelope.kdf !== 'PBKDF2-SHA-256' ||
        envelope.iterations !== KDF_ITERATIONS) {
      throw new Error('Formato de copia cifrada no compatible.');
    }

    const salt = fromBase64(envelope.salt);
    const iv = fromBase64(envelope.iv);
    const ciphertext = fromBase64(envelope.ciphertext);
    if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
      throw new Error('La copia cifrada está incompleta o dañada.');
    }

    const key = await deriveEncryptionKey(passphrase, salt);
    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 },
        key,
        ciphertext
      );
      return JSON.parse(decoder.decode(plaintext));
    } catch {
      throw new Error('No se ha podido descifrar. Comprueba la clave de cifrado o la integridad de la copia.');
    }
  }

  window.NEXUS_SYNC_CRYPTO = Object.freeze({
    version: VERSION,
    iterations: KDF_ITERATIONS,
    encryptSnapshot,
    decryptSnapshot
  });
})();
