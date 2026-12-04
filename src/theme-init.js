try {
  const mode = localStorage.getItem('yajilin-theme') || 'system';
  document.documentElement.dataset.theme = mode === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : mode;
} catch {}
