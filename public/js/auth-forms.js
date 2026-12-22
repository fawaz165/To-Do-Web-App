(function () {
  const eyeOnSvg =
    '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const eyeOffSvg =
    '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';

  function randomInt(maxExclusive) {
    const array = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let rand;
    do {
      window.crypto.getRandomValues(array);
      rand = array[0];
    } while (rand >= limit);
    return rand % maxExclusive;
  }

  function generateStrongPassword() {
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const digits = '23456789';
    const special = '!@#$%^&*_-+=';
    const all = lower + upper + digits + special;

    const chars = [
      lower[randomInt(lower.length)],
      upper[randomInt(upper.length)],
      digits[randomInt(digits.length)],
      special[randomInt(special.length)],
    ];
    for (let i = chars.length; i < 16; i += 1) {
      chars.push(all[randomInt(all.length)]);
    }
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }

    const pwdInput = document.getElementById('password');
    const toggleBtn = document.getElementById('toggleBtn');
    if (pwdInput) {
      pwdInput.type = 'text';
      pwdInput.value = chars.join('');
    }
    if (toggleBtn) {
      toggleBtn.innerHTML = eyeOffSvg;
      toggleBtn.setAttribute('aria-label', 'Hide password');
      toggleBtn.setAttribute('aria-pressed', 'true');
    }
  }

  function togglePasswordVisibility() {
    const pwdInput = document.getElementById('password');
    const toggleBtn = document.getElementById('toggleBtn');
    if (!pwdInput || !toggleBtn) return;

    if (pwdInput.type === 'password') {
      pwdInput.type = 'text';
      toggleBtn.innerHTML = eyeOffSvg;
      toggleBtn.setAttribute('aria-label', 'Hide password');
      toggleBtn.setAttribute('aria-pressed', 'true');
    } else {
      pwdInput.type = 'password';
      toggleBtn.innerHTML = eyeOnSvg;
      toggleBtn.setAttribute('aria-label', 'Show password');
      toggleBtn.setAttribute('aria-pressed', 'false');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', function () {
        const btn = document.getElementById('login-submit');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Logging in...';
        }
      });
    }

    const registerForm = document.getElementById('register-form');
    if (registerForm) {
      registerForm.addEventListener('submit', function () {
        const btn = document.getElementById('register-submit');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Creating account...';
        }
      });
    }

    const suggestBtn = document.getElementById('suggest-password-btn');
    if (suggestBtn) {
      suggestBtn.addEventListener('click', generateStrongPassword);
    }

    const toggleBtn = document.getElementById('toggleBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', togglePasswordVisibility);
    }
  });
})();
