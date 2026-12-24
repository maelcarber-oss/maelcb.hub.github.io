/* NEXUS SYNC — encrypted-envelope transport.
 * This module handles account sessions and revision-checked storage only.
 * Plaintext app data and encryption passphrases must never be passed here.
 */
(() => {
  'use strict';

  const TABLE = 'nexus_sync_v1';
  const CONFIG = window.NEXUS_SYNC_CONFIG || {};
  let client = null;

  function getClient() {
    if (client) return client;
    if (!CONFIG.url || !CONFIG.anonKey ||
        String(CONFIG.url).includes('PEGA_AQUI') ||
        String(CONFIG.anonKey).includes('PEGA_AQUI')) {
      throw new Error('Falta configurar la conexión de NEXUS SYNC.');
    }
    if (!window.supabase?.createClient) {
      throw new Error('No se ha cargado la biblioteca de conexión.');
    }
    client = window.supabase.createClient(CONFIG.url, CONFIG.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return client;
  }

  async function requireUser() {
    const { data, error } = await getClient().auth.getUser();
    if (error) throw error;
    if (!data?.user) throw new Error('Inicia sesión para continuar.');
    return data.user;
  }

  async function signUp(email, password) {
    const address = String(email || '').trim().toLowerCase();
    if (!address || !address.includes('@')) throw new Error('Escribe un correo válido.');
    if (typeof password !== 'string' || password.length < 12) {
      throw new Error('La contraseña de la cuenta debe tener al menos 12 caracteres.');
    }
    return getClient().auth.signUp({ email: address, password });
  }

  async function signIn(email, password) {
    const address = String(email || '').trim().toLowerCase();
    if (!address || typeof password !== 'string' || !password) {
      throw new Error('Escribe el correo y la contraseña de tu cuenta.');
    }
    return getClient().auth.signInWithPassword({ email: address, password });
  }

  async function signOut() {
    const { error } = await getClient().auth.signOut();
    if (error) throw error;
  }

  async function getSession() {
    const { data, error } = await getClient().auth.getSession();
    if (error) throw error;
    return data.session;
  }

  async function readEnvelope() {
    const user = await requireUser();
    const { data, error } = await getClient()
      .from(TABLE)
      .select('envelope,revision,updated_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  async function createEnvelope(envelope) {
    const user = await requireUser();
    validateEnvelope(envelope);
    const { data, error } = await getClient()
      .from(TABLE)
      .insert({ user_id: user.id, envelope, revision: 1 })
      .select('revision,updated_at')
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('Ya existe una copia en la nube. Vuelve a descargarla antes de guardar.');
      throw error;
    }
    return data;
  }

  async function updateEnvelope(envelope, expectedRevision) {
    const user = await requireUser();
    validateEnvelope(envelope);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw new Error('La revisión local no es válida.');
    }
    const { data, error } = await getClient()
      .from(TABLE)
      .update({
        envelope,
        revision: expectedRevision + 1,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', user.id)
      .eq('revision', expectedRevision)
      .select('revision,updated_at')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('CONFLICT: la copia de la nube ha cambiado. Descárgala y compara antes de guardar.');
    return data;
  }

  function validateEnvelope(envelope) {
    if (!envelope || envelope.version !== 1 ||
        envelope.algorithm !== 'AES-GCM-256' ||
        envelope.kdf !== 'PBKDF2-SHA-256' ||
        envelope.iterations !== 310000 ||
        typeof envelope.salt !== 'string' ||
        typeof envelope.iv !== 'string' ||
        typeof envelope.ciphertext !== 'string' ||
        !envelope.salt || !envelope.iv || !envelope.ciphertext) {
      throw new Error('Solo se pueden enviar paquetes NEXUS cifrados compatibles.');
    }
  }

  window.NEXUS_SYNC_CLOUD = Object.freeze({
    signUp,
    signIn,
    signOut,
    getSession,
    readEnvelope,
    createEnvelope,
    updateEnvelope
  });
})();
