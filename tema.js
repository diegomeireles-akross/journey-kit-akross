try { var t = localStorage.getItem('akross_theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* sem armazenamento */ }
