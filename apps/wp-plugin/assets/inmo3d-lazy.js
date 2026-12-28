(function () {
  function mountIframe(facade) {
    if (!facade || facade.dataset.inmo3dLoaded === '1') return;
    var src = facade.getAttribute('data-inmo3d-src');
    var title = facade.getAttribute('data-inmo3d-title') || 'Tour Virtual 3D';
    if (!src) return;

    facade.dataset.inmo3dLoaded = '1';
    var iframe = document.createElement('iframe');
    iframe.src = src;
    iframe.title = title;
    iframe.className = 'inmo3d-iframe';
    iframe.setAttribute('allow', 'fullscreen; xr-spatial-tracking; accelerometer; gyroscope');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('loading', 'eager');

    facade.innerHTML = '';
    facade.style.cursor = 'default';
    facade.removeAttribute('role');
    facade.removeAttribute('tabindex');
    facade.appendChild(iframe);
  }

  document.addEventListener('click', function (e) {
    var facade = e.target.closest ? e.target.closest('.inmo3d-facade') : null;
    if (facade) {
      mountIframe(facade);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var facade = e.target.closest ? e.target.closest('.inmo3d-facade') : null;
    if (facade) {
      e.preventDefault();
      mountIframe(facade);
    }
  });
})();
