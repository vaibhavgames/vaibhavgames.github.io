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
   * Keeps exactly one [data-square] element in the tab order (roving tabindex).
   */
  function syncRovingTabindex(boardEl, preferredSq = null) {
    if (!boardEl || typeof boardEl.querySelectorAll !== "function") return;
    const squares = Array.from(boardEl.querySelectorAll("[data-square]"));
    if (squares.length === 0) return;

    const want = preferredSq !== null && preferredSq !== undefined
      ? String(preferredSq)
      : boardEl.dataset.rovingSq;

    let chosen = null;
    if (want !== undefined && want !== "") {
      chosen = squares.find((el) => el.dataset.square === want && !el.disabled) || null;
    }
    if (!chosen) {
      chosen = squares.find((el) => el.getAttribute("tabindex") === "0" && !el.disabled) || null;
    }
    if (!chosen) {
      chosen = squares.find((el) => !el.disabled) || squares[0];
    }

    boardEl.dataset.rovingSq = chosen.dataset.square || "";
    for (const el of squares) {
      el.setAttribute("tabindex", el === chosen ? "0" : "-1");
    }
  }

  /**
   * Restores keyboard focus to the square with the captured data-square value.
   */
  function restoreBoardFocus(boardEl, sqStr) {
    if (!boardEl) return;
    syncRovingTabindex(boardEl, sqStr);
    if (sqStr === null || sqStr === undefined) return;
    const target = boardEl.querySelector(`[data-square="${CSS.escape(String(sqStr))}"]`);
    if (target && !target.disabled && typeof target.focus === "function") {
      target.focus({ preventScroll: true });
    }
  }

  /**
   * Enables Arrow-key / Home / End / Escape navigation across any grid board
   * (square or rectangular) with roving tabindex.
   */
  function attachBoardKeyboardNav(boardEl, options = {}) {
    if (!boardEl || typeof boardEl.addEventListener !== "function") {
      return { destroy: () => {} };
    }

    const getSize = typeof options.getSize === "function" ? options.getSize : () => 8;
    const getCols = typeof options.getCols === "function" ? options.getCols : getSize;
    const getRows = typeof options.getRows === "function" ? options.getRows : null;
    const onEscape = typeof options.onEscape === "function" ? options.onEscape : null;

    function onPointerDown(e) {
      boardEl.dataset.kbdNav = "0";
      const sqBtn = e.target && e.target.closest ? e.target.closest("[data-square]") : null;
      if (sqBtn && boardEl.contains(sqBtn) && !sqBtn.disabled) {
        syncRovingTabindex(boardEl, sqBtn.dataset.square);
      }
    }

    function onFocusIn(e) {
      const sqBtn = e.target && e.target.closest ? e.target.closest("[data-square]") : null;
      if (sqBtn && boardEl.contains(sqBtn) && !sqBtn.disabled) {
        syncRovingTabindex(boardEl, sqBtn.dataset.square);
      }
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

      const cols = Math.max(1, Number(getCols()) || Math.round(Math.sqrt(total)));
      const rows = Math.max(1, getRows ? (Number(getRows()) || Math.ceil(total / cols)) : Math.ceil(total / cols));
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      let nextIdx = null;

      if (e.key === "ArrowRight") nextIdx = row * cols + ((col + 1) % cols);
      else if (e.key === "ArrowLeft") nextIdx = row * cols + ((col + cols - 1) % cols);
      else if (e.key === "ArrowDown") nextIdx = ((row + 1) % rows) * cols + col;
      else if (e.key === "ArrowUp") nextIdx = ((row + rows - 1) % rows) * cols + col;
      else if (e.key === "Home") nextIdx = e.ctrlKey ? 0 : row * cols;
      else if (e.key === "End") nextIdx = e.ctrlKey ? total - 1 : Math.min(total - 1, row * cols + cols - 1);

      if (nextIdx !== null && squares[nextIdx]) {
        e.preventDefault();
        syncRovingTabindex(boardEl, squares[nextIdx].dataset.square);
        squares[nextIdx].focus();
      }
    }

    boardEl.addEventListener("pointerdown", onPointerDown);
    boardEl.addEventListener("focusin", onFocusIn);
    boardEl.addEventListener("keydown", onKeyDown);
    syncRovingTabindex(boardEl);

    return {
      destroy() {
        boardEl.removeEventListener("pointerdown", onPointerDown);
        boardEl.removeEventListener("focusin", onFocusIn);
        boardEl.removeEventListener("keydown", onKeyDown);
      },
    };
  }

  root.VaibhavBoardNav = {
    captureBoardFocus,
    restoreBoardFocus,
    syncRovingTabindex,
    attachBoardKeyboardNav,
  };
})(typeof window !== "undefined" ? window : globalThis);
