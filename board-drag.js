(function (root) {
  "use strict";

  const DRAG_THRESHOLD_PX = 6;

  /**
   * Enables unified mouse & touch drag-and-drop on a board element using Pointer Events.
   * Taps that move <= DRAG_THRESHOLD_PX fall through to the normal square click handler.
   */
  function attachBoardPointerDrag(boardEl, options = {}) {
    if (!boardEl || typeof boardEl.addEventListener !== "function") {
      return { destroy: () => {} };
    }

    const pieceSelector = options.pieceSelector || ".piece.movable, .piece-token.movable";
    const canDrag = typeof options.canDrag === "function" ? options.canDrag : () => true;
    const onDragStart = typeof options.onDragStart === "function" ? options.onDragStart : () => {};
    const onDrop = typeof options.onDrop === "function" ? options.onDrop : () => false;
    const onDragCancel = typeof options.onDragCancel === "function" ? options.onDragCancel : () => {};

    let active = null;
    let suppressClickUntil = 0;

    function clearHoverHighlight() {
      if (active && active.hoverEl) {
        active.hoverEl.classList.remove("drag-over");
        active.hoverEl = null;
      }
    }

    function cleanupVisuals() {
      clearHoverHighlight();
      if (active && active.sourcePieceEl && active.sourcePieceEl.isConnected) {
        active.sourcePieceEl.classList.remove("dragging-source");
      }
      if (active && active.ghostEl && active.ghostEl.parentNode) {
        active.ghostEl.remove();
      }
    }

    function createGhost(pieceEl, squareEl, x, y) {
      const rect = squareEl.getBoundingClientRect();
      const ghost = document.createElement("div");
      const isToken = pieceEl.classList.contains("piece-token");
      if (isToken) {
        const colorCls = pieceEl.classList.contains("gold") ? "gold" : "silver";
        const frozenCls = pieceEl.classList.contains("frozen") ? " frozen" : "";
        ghost.className = `board-drag-ghost piece-token ${colorCls}${frozenCls}`;
      } else {
        ghost.className = "board-drag-ghost";
      }
      const scale = isToken ? 0.8 : 0.86;
      const size = Math.max(28, Math.round(Math.min(rect.width, rect.height) * scale));
      ghost.style.width = `${size}px`;
      ghost.style.height = `${size}px`;
      ghost.style.left = `${x}px`;
      ghost.style.top = `${y}px`;
      ghost.innerHTML = pieceEl.innerHTML;
      document.body.appendChild(ghost);
      return ghost;
    }

    function findSquareAt(x, y) {
      const el = document.elementFromPoint(x, y);
      if (!el || !boardEl.contains(el)) return null;
      const sqBtn = el.closest("[data-square]");
      return sqBtn && boardEl.contains(sqBtn) ? sqBtn : null;
    }

    function onPointerDown(e) {
      if (active) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      const pieceEl = e.target && e.target.closest ? e.target.closest(pieceSelector) : null;
      if (!pieceEl || !boardEl.contains(pieceEl)) return;

      const squareEl = pieceEl.closest("[data-square]");
      if (!squareEl) return;

      const rawSq = squareEl.dataset.square;
      if (rawSq === undefined || rawSq === "") return;
      const fromSq = Number(rawSq);
      if (!Number.isFinite(fromSq) || !canDrag(fromSq)) return;

      active = {
        pointerId: e.pointerId,
        fromSq,
        startX: e.clientX,
        startY: e.clientY,
        squareEl,
        sourcePieceEl: pieceEl,
        ghostEl: null,
        hoverEl: null,
        dragging: false,
      };
    }

    function onPointerMove(e) {
      if (!active || e.pointerId !== active.pointerId) return;

      const dx = e.clientX - active.startX;
      const dy = e.clientY - active.startY;
      if (!active.dragging) {
        if (Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) return;
        active.dragging = true;
        active.sourcePieceEl.classList.add("dragging-source");
        active.ghostEl = createGhost(active.sourcePieceEl, active.squareEl, e.clientX, e.clientY);
        onDragStart(active.fromSq);
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      if (active.ghostEl) {
        active.ghostEl.style.left = `${e.clientX}px`;
        active.ghostEl.style.top = `${e.clientY}px`;
      }

      const targetEl = findSquareAt(e.clientX, e.clientY);
      if (targetEl !== active.hoverEl) {
        clearHoverHighlight();
        if (targetEl && Number(targetEl.dataset.square) !== active.fromSq) {
          targetEl.classList.add("drag-over");
          active.hoverEl = targetEl;
        }
      }
    }

    function finishPointer(e, isCancel) {
      if (!active || (e && e.pointerId !== undefined && e.pointerId !== active.pointerId)) return;
      const cur = active;
      cleanupVisuals();
      active = null;

      if (!cur.dragging) return;

      if (isCancel) {
        onDragCancel(cur.fromSq);
        return;
      }

      const targetEl = findSquareAt(e.clientX, e.clientY);
      if (targetEl) {
        suppressClickUntil = Date.now() + 350;
      }
      const rawTarget = targetEl ? targetEl.dataset.square : "";
      const targetSq = rawTarget !== undefined && rawTarget !== "" ? Number(rawTarget) : null;
      if (targetSq === null || !Number.isFinite(targetSq) || targetSq === cur.fromSq) {
        onDragCancel(cur.fromSq);
        return;
      }

      onDrop(cur.fromSq, targetSq);
    }

    function onPointerUp(e) {
      finishPointer(e, false);
    }

    function onPointerCancel(e) {
      finishPointer(e, true);
    }

    function onWindowBlur() {
      if (active) finishPointer(null, true);
    }

    function onClickCapture(e) {
      if (Date.now() < suppressClickUntil) {
        suppressClickUntil = 0;
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }

    boardEl.addEventListener("pointerdown", onPointerDown);
    boardEl.addEventListener("click", onClickCapture, true);
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onWindowBlur);

    return {
      destroy() {
        cleanupVisuals();
        active = null;
        boardEl.removeEventListener("pointerdown", onPointerDown);
        boardEl.removeEventListener("click", onClickCapture, true);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerCancel);
        window.removeEventListener("blur", onWindowBlur);
      },
    };
  }

  root.VaibhavBoardDrag = {
    attachBoardPointerDrag,
  };
})(typeof window !== "undefined" ? window : globalThis);
