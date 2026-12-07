/* The theme is applied before the stylesheet paints, so there is no flash. */
(() => {
  try {
    const saved = localStorage.getItem('emojicraft.theme');
    document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();
