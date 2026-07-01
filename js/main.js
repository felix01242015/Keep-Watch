(function () {
  const canvas = document.getElementById("game");
  const game = new Game(canvas);

  function resize() {
    const stage = document.getElementById("stage");
    const availW = stage.clientWidth;
    const availH = stage.clientHeight;
    const scale = Math.min(availW / CANVAS_W, availH / CANVAS_H);
    canvas.style.width = `${CANVAS_W * scale}px`;
    canvas.style.height = `${CANVAS_H * scale}px`;
  }
  window.addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", resize);
  resize();

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    game.step(dt);
    game.render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Integration hooks for automated testing / tooling.
  window.render_game_to_text = () => game.renderGameToText();
  window.advanceTime = (ms) => game.advanceTime(ms);
  window.__game = game;
})();
