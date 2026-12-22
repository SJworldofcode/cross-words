// theme.js
// Light or dark colours. The choice is remembered on this device.
// If nothing has been chosen yet, the device's own setting is used.
//
// This file loads in the page <head> so the right theme is applied before the
// page is drawn. The button wiring waits for the page to finish loading.

(function () {
  'use strict';

  const KEY = 'bibleCrossword.theme';

  function savedChoice() {
    try {
      const value = localStorage.getItem(KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch (err) {
      return null;
    }
  }

  function systemChoice() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
  }

  applyTheme(savedChoice() || systemChoice());

  document.addEventListener('DOMContentLoaded', function () {
    const button = document.getElementById('theme-toggle');
    if (!button) return;

    function updateLabel() {
      const isDark = document.documentElement.dataset.theme === 'dark';
      // The label names the mode the button will switch to.
      button.textContent = isDark ? 'Light mode' : 'Dark mode';
      button.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    }

    button.addEventListener('click', function () {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try {
        localStorage.setItem(KEY, next);
      } catch (err) {
        // Storage blocked: the theme still changes for this visit.
      }
      updateLabel();
    });

    updateLabel();
  });
})();
