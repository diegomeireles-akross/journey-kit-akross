// Aplica o tema antes de desenhar a página: a escolha salva ou, sem escolha, o do sistema operacional.
(function () {
  var salvo = null;
  try { salvo = localStorage.getItem('akross_theme'); } catch (e) { /* sem armazenamento */ }
  var raiz = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (salvo) raiz.dataset.theme = salvo;
  else if (mq) {
    raiz.dataset.theme = mq.matches ? 'dark' : 'light';
    var seguir = function (e) {
      var agora = null; try { agora = localStorage.getItem('akross_theme'); } catch (x) { /* */ }
      if (agora) return; // a pessoa escolheu: não segue mais o sistema
      raiz.dataset.theme = e.matches ? 'dark' : 'light';
      window.dispatchEvent(new Event('jk-tema'));
    };
    if (mq.addEventListener) mq.addEventListener('change', seguir); else if (mq.addListener) mq.addListener(seguir);
  }
})();
