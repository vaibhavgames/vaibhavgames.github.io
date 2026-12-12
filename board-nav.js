(function (root) {
  "use strict";

  /**
   * Captures keyboard focus on a board square before a full DOM rebuild,
   * avoiding unwanted focus rings after mouse/touch clicks.
   */
  function captureBoardFocus(boardEl) {
    if (!boardEl || typeof document === "undefined") return null;
    const active = document.activeElement;
    if (!active || !boardEl.contains(active)) return null;
    const sqEl = active.closest ? active.closest("[data-square]") : null;
    if (!sqEl) return null;
    const isKeyboard =
      boardEl.dataset.kbdNav === "1" ||
      (typeof sqEl.matches === "function" && sqEl.matches(":focus-visible"));
    return isKeyboard ? sqEl.dataset.square : null;
  }

  /**
   * Restores keyboard focus to the square with the captured data-square value.
   */
  function restoreBoardFocus(boardEl, sqStr) {
    if (!boardEl || sqStr === null || sqStr === undefined) return;
    const target = boardEl.querySelector(`[data-square="${CSS.escape(String(sqStr))}"]`);
    if (target && typeof target.focus === "function") {
      target.focus({ preventScroll: true });
    }
  }

  /**
   * Enables Arrow-key / Home / End / Escape navigation across any N×N grid board.
   */
  function attachBoardKeyboardNav(boardEl, options = {}) {
    if (!boardEl || typeof boardEl.addEventListener !== "function") {
      return { destroy: () => {} };
    }

    const getSize = typeof options.getSize === "function" ? options.getSize : () => 8;
    const onEscape = typeof options.onEscape === "function" ? options.onEscape : null;

    function onPointerDown() {
      boardEl.dataset.kbdNav = "0";
    }

    function onKeyDown(e) {
      boardEl.dataset.kbdNav = "1";

      if (e.key === "Escape") {
        if (onEscape) {
          onEscape();
        }
        return;
      }

      const activeBtn = e.target && e.target.closest ? e.target.closest("[data-square]") : null;
      if (!activeBtn || !boardEl.contains(activeBtn)) return;

      const squares = Array.from(boardEl.querySelectorAll("[data-square]"));
      const total = squares.length;
      if (total === 0) return;

      const idx = squares.indexOf(activeBtn);
      if (idx < 0) return;

      const size = Math.max(1, Number(getSize()) || Math.round(Math.sqrt(total)));
      const row = Math.floor(idx / size);
      const col = idx % size;
      let nextIdx = null;

      if (e.key === "ArrowRight") nextIdx = row * size + ((col + 1) % size);
      else if (e.key === "ArrowLeft") nextIdx = row * size + ((col + size - 1) % size);
      else if (e.key === "ArrowDown") nextIdx = ((row + 1) % size) * size + col;
      else if (e.key === "ArrowUp") nextIdx = ((row + size - 1) % size) * size + col;
      else if (e.key === "Home") nextIdx = e.ctrlKey ? 0 : row * size;
      else if (e.key === "End") nextIdx = e.ctrlKey ? total - 1 : Math.min(total - 1, row * size + size - 1);

      if (nextIdx !== null && squares[nextIdx]) {
        e.preventDefault();
        squares[nextIdx].focus();
      }
    }

    boardEl.addEventListener("pointerdown", onPointerDown);
    boardEl.addEventListener("keydown", onKeyDown);

    return {
      destroy() {
        boardEl.removeEventListener("pointerdown", onPointerDown);
        boardEl.removeEventListener("keydown", onKeyDown);
      },
    };
  }

  root.VaibhavBoardNav = {
    captureBoardFocus,
    restoreBoardFocus,
    attachBoardKeyboardNav,
  };
})(typeof window !== "undefined" ? window : globalThis);
