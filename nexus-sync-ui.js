/* NEXUS SYNC UI — explicit, user-triggered cloud operations only. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
  function show(message, type = '') {
    const node = $('nexusSyncMessage');
    if (!node) return;
    node.textContent = message;
    node.dataset.state = type;
  }
  function downloadBackup(snapshot) {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nexus-hub-antes-de-restaurar-' + new Date().toISOString().slice(0,10) + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function addPanel() {
    const grid = document.querySelector('#page-configuracion .settings-grid');
    if (!grid || $('nexusSyncPanel')) return;
    const panel = document.createElement('article');
    panel.className = 'panel settings-card';
    panel.id = 'nexusSyncPanel';
    panel.innerHTML = `
      <h2>NEXUS SYNC</h2>
      <p class="muted">Sincroniza una copia cifrada entre tus dispositivos. El modo local sigue funcionando sin Internet.</p>
      <label>Correo de la cuenta
        <input id="nexusSyncEmail" type="email" autocomplete="username" placeholder="tu-correo@ejemplo.com">
      </label>
      <label>Contraseña de la cuenta
        <input id="nexusSyncAccountPassword" type="password" autocomplete="current-password" placeholder="Contraseña de Supabase">
      </label>
      <div class="button-stack">
        <button class="secondary-btn" id="nexusSyncSignUp" type="button">Crear cuenta SYNC</button>
        <button class="secondary-btn" id="nexusSyncSignIn" type="button">Iniciar sesión</button>
        <button class="secondary-btn" id="nexusSyncSignOut" type="button">Cerrar sesión SYNC</button>
      </div>
      <div class="divider"></div>
      <label>Clave de cifrado SYNC (mínimo 12 caracteres)
        <input id="nexusSyncPassphrase" type="password" autocomplete="new-password" placeholder="No es la contraseña de tu cuenta">
      </label>
      <small class="muted">Esta clave cifra tus datos antes de enviarlos. No se guarda ni se envía al servidor. Si la pierdes, no podremos recuperar la copia.</small>
      <div class="button-stack">
        <button class="secondary-btn" id="nexusSyncStatus" type="button">Comprobar copia en la nube</button>
        <button class="primary-btn" id="nexusSyncCreate" type="button">Crear primera copia cifrada</button>
        <button class="secondary-btn" id="nexusSyncUpdate" type="button">Actualizar copia cifrada</button>
        <button class="secondary-btn" id="nexusSyncDownload" type="button">Comprobar y descifrar copia</button>
        <button class="danger-outline" id="nexusSyncRestore" type="button">Restaurar copia en este dispositivo</button>
      </div>
      <p id="nexusSyncMessage" class="muted" role="status" aria-live="polite">SYNC todavía no está conectado.</p>
    `;
    grid.appendChild(panel);
    $('nexusSyncSignUp').onclick = () => run(async () => {
      const result = await window.NEXUS_SYNC_CLOUD.signUp($('nexusSyncEmail').value, $('nexusSyncAccountPassword').value);
      if (result.error) throw result.error;
      $('nexusSyncAccountPassword').value = '';
      if (result.data?.session) show('Cuenta creada y sesión iniciada.', 'success');
      else show('Solicitud enviada. Revisa el correo para confirmar la cuenta antes de iniciar sesión.', 'success');
    });
    $('nexusSyncSignIn').onclick = () => run(async () => {
      const result = await window.NEXUS_SYNC_CLOUD.signIn($('nexusSyncEmail').value, $('nexusSyncAccountPassword').value);
      if (result.error) throw result.error;
      $('nexusSyncAccountPassword').value = '';
      show('Sesión iniciada correctamente.', 'success');
    });
    $('nexusSyncSignOut').onclick = () => run(async () => {
      await window.NEXUS_SYNC_CLOUD.signOut();
      show('Sesión SYNC cerrada. Tus datos locales no se han modificado.', 'success');
    });
    $('nexusSyncStatus').onclick = () => run(async () => {
      const status = await window.NEXUS_SYNC_MANAGER.getCloudStatus();
      show(status.hasCopy ? 'Hay una copia cifrada. Revisión ' + status.revision + (status.updatedAt ? ' · actualizada: ' + new Date(status.updatedAt).toLocaleString('es-ES') : '') : 'No existe todavía una copia en la nube.', 'success');
    });
    $('nexusSyncCreate').onclick = () => run(async () => {
      const revision = await window.NEXUS_SYNC_MANAGER.createCloudCopy(passphrase());
      show('Primera copia cifrada creada. Revisión ' + revision.revision + '.', 'success');
    });
    $('nexusSyncUpdate').onclick = () => run(async () => {
      const status = await window.NEXUS_SYNC_MANAGER.getCloudStatus();
      if (!status.hasCopy) throw new Error('Primero crea una copia en la nube.');
      const revision = await window.NEXUS_SYNC_MANAGER.updateCloudCopy(passphrase(), status.revision);
      show('Copia cifrada actualizada. Revisión ' + revision.revision + '.', 'success');
    });
    $('nexusSyncDownload').onclick = () => run(async () => {
      const copy = await window.NEXUS_SYNC_MANAGER.downloadCloudCopy(passphrase());
      show('La copia se ha descifrado correctamente. Revisión ' + copy.revision + '. No se han cambiado tus datos locales.', 'success');
    });
    $('nexusSyncRestore').onclick = () => run(async () => {
      const key = passphrase();
      if (!confirm('Vas a reemplazar los datos de este dispositivo por la copia de la nube. Antes se descargará una copia de seguridad local. ¿Continuar?')) return;
      const before = await window.NEXUS_PROFILE_STORE.getSnapshot();
      downloadBackup(before);
      const result = await window.NEXUS_SYNC_MANAGER.restoreCloudCopy(key);
      show('Copia restaurada. Revisión ' + result.revision + '. También se ha descargado una copia de seguridad anterior.', 'success');
    });
  }
  function passphrase() {
    const value = $('nexusSyncPassphrase')?.value || '';
    if (value.length < 12) throw new Error('La clave de cifrado SYNC debe tener al menos 12 caracteres.');
    return value;
  }
  async function run(operation) {
    const buttons = [...document.querySelectorAll('#nexusSyncPanel button')];
    buttons.forEach(button => button.disabled = true);
    show('Procesando…');
    try { await operation(); }
    catch (error) {
      console.error('NEXUS SYNC', error);
      show(error?.message || 'No se ha podido completar la operación.', 'error');
    } finally { buttons.forEach(button => button.disabled = false); }
  }
  function start() {
    addPanel();
    if (!window.NEXUS_SYNC_CLOUD || !window.NEXUS_SYNC_MANAGER) {
      show('Los módulos SYNC no están disponibles. Comprueba la conexión y vuelve a cargar.', 'error');
      return;
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
