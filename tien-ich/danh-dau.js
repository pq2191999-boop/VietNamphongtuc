(() => {
  "use strict";

  window.VNPT_HIGHLIGHTS = function setupHighlights(book, start, erase, onStart, onNote) {
    const tray = document.querySelector("#highlightTools");
    const hint = document.querySelector("#highlightHint");
    const colorPicker = document.querySelector("#highlightColors");
    const colorButtons = [...colorPicker.querySelectorAll("[data-highlight-color]")];
    const paint = document.querySelector("#paintHighlight");
    const clear = document.querySelector("#clearHighlight");
    const noteSelection = document.querySelector("#noteSelection");
    const storageKey = "vnpt-text-highlights";
    const validColors = new Set(["yellow", "green", "pink", "blue"]);
    const ranges = new Map();
    let selected = [];
    let selectedColor = "yellow";
    let eraseMode = false;
    let lastPainted = [];
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      for (const [key, items] of saved) {
        if (!/^\d+:(?:text|label|title)$/.test(key) || !Array.isArray(items)) continue;
        const validItems = items.flatMap(item => {
          if (!Array.isArray(item) || (item.length !== 2 && item.length !== 3)) return [];
          const [from, to, color = "yellow"] = item;
          if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) ||
              from < 0 || to <= from || !validColors.has(color)) return [];
          return [[from, to, color]];
        }).sort((a, b) => a[0] - b[0]);
        if (validItems.length) ranges.set(key, validItems);
      }
    } catch (error) {
      console.error("Không thể tải phần tô sáng đã lưu.", error);
    }

    function refresh(root) {
      for (const run of root.querySelectorAll("[data-highlight-run]")) {
        const intervals = ranges.get(run.dataset.highlightRun) || [];
        if (!intervals.length && !run.firstElementChild) continue;
        const content = run.textContent;
        const base = Number(run.dataset.highlightOffset || 0);
        let cursor = 0;
        const result = document.createDocumentFragment();
        for (const [from, to, color] of intervals) {
          const first = Math.max(cursor, from - base);
          const last = Math.min(content.length, to - base);
          if (last <= first) continue;
          if (first > cursor) result.append(content.slice(cursor, first));
          const mark = document.createElement("mark");
          mark.className = "saved-highlight";
          mark.dataset.highlightColor = color;
          mark.textContent = content.slice(first, last);
          mark.dataset.eraseFrom = from;
          mark.dataset.eraseTo = to;
          if (eraseMode) {
            mark.tabIndex = 0;
            mark.setAttribute("role", "button");
            mark.setAttribute("aria-label", "Bỏ tô sáng đoạn " + mark.textContent);
          }
          result.append(mark);
          cursor = last;
        }
        if (cursor < content.length) result.append(content.slice(cursor));
        run.replaceChildren(result);
      }
    }

    function selectionParts() {
      const selection = document.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return [];
      const range = selection.getRangeAt(0);
      const inside = node => node && book.contains(node);
      if (!inside(range.startContainer) || !inside(range.endContainer)) return [];
      const parts = [];
      for (const run of book.querySelectorAll(".half .page-text [data-highlight-run]")) {
        if (!range.intersectsNode(run) || !run.getClientRects().length) continue;
        const part = document.createRange();
        part.selectNodeContents(run);
        const offset = Number(run.dataset.highlightOffset || 0);
        let from = offset;
        if (run.contains(range.startContainer)) {
          part.setEnd(range.startContainer, range.startOffset);
          from += part.toString().length;
          part.selectNodeContents(run);
        }
        let to = offset + run.textContent.length;
        if (run.contains(range.endContainer)) {
          part.setEnd(range.endContainer, range.endOffset);
          to = offset + part.toString().length;
        }
        if (to > from) parts.push({ key: run.dataset.highlightRun, from, to });
      }
      return parts;
    }

    function markedPart(mark) {
      return { key: mark.closest("[data-highlight-run]").dataset.highlightRun,
        from: Number(mark.dataset.eraseFrom), to: Number(mark.dataset.eraseTo) };
    }

    function visibleMarks() {
      return [...book.querySelectorAll(".half .saved-highlight")].filter(mark => mark.getClientRects().length);
    }

    function positionTray() {
      const selection = document.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      const halfWidth = tray.offsetWidth / 2;
      const center = Math.max(halfWidth + 8, Math.min(window.innerWidth - halfWidth - 8, rect.left + rect.width / 2));
      let top = rect.top - tray.offsetHeight - 8;
      if (top < 8) top = Math.min(window.innerHeight - tray.offsetHeight - 8, rect.bottom + 8);
      tray.style.left = `${center}px`;
      tray.style.top = `${Math.max(8, top)}px`;
    }

    function updateSelection(message) {
      selected = document.body.classList.contains("highlight-mode") && !eraseMode ? selectionParts() : [];
      const showTray = eraseMode || selected.length > 0;
      tray.hidden = !showTray;
      const hasMarkedSelection = selected.some(({ key, from, to }) =>
        (ranges.get(key) || []).some(interval => interval[0] < to && interval[1] > from)
      );
      colorPicker.hidden = eraseMode;
      paint.hidden = eraseMode;
      noteSelection.hidden = eraseMode;
      paint.disabled = !selected.length;
      noteSelection.disabled = !selected.length;
      clear.textContent = eraseMode ? "Bỏ tô trên trang đang mở" : "Bỏ tô";
      clear.disabled = eraseMode ? !visibleMarks().length : !hasMarkedSelection && !visibleMarks().length;
      hint.textContent = message || (eraseMode ? "Nhấp vào chỗ đã tô để bỏ tô." :
        selected.length ? "Chọn màu rồi tô sáng hoặc ghi chú đoạn đã chọn." : "Chọn đoạn chữ khi đang đọc.");
      if (showTray && !eraseMode) positionTray();
    }

    function apply(remove, targets = selected) {
      const added = [];
      for (const { key, from, to } of targets) {
        const previous = ranges.get(key) || [];
        let updated;
        if (remove) {
          updated = previous.flatMap(([a, b, color]) => {
            if (b <= from || a >= to) return [[a, b, color]];
            const remaining = [];
            if (a < from) remaining.push([a, from, color]);
            if (b > to) remaining.push([to, b, color]);
            return remaining;
          });
        } else {
          updated = previous.flatMap(([a, b, color]) => {
            if (b <= from || a >= to) return [[a, b, color]];
            const remaining = [];
            if (a < from) remaining.push([a, from, color]);
            if (b > to) remaining.push([to, b, color]);
            return remaining;
          });
          updated.push([from, to, selectedColor]);
          updated.sort((a, b) => a[0] - b[0]);
          updated = updated.reduce((merged, interval) => {
            const last = merged.at(-1);
            if (last && last[2] === interval[2] && interval[0] <= last[1]) {
              last[1] = Math.max(last[1], interval[1]);
            } else {
              merged.push([...interval]);
            }
            return merged;
          }, []);
          added.push({ key, from, to });
        }
        if (updated.length) ranges.set(key, updated);
        else ranges.delete(key);
      }
      lastPainted = added;
      let saveError = null;
      try {
        localStorage.setItem(storageKey, JSON.stringify([...ranges]));
      } catch (error) {
        saveError = error;
        console.error("Không thể lưu phần tô sáng trong trình duyệt.", error);
      }
      document.getSelection()?.removeAllRanges();
      refresh(book);
      updateSelection(remove ? "Đã bỏ tô sáng." : "Đã tô sáng.");
      if (saveError) hint.textContent = "Không lưu được phần tô sáng. Hãy kiểm tra quyền lưu trữ của trình duyệt.";
    }

    function setMode(on, removing = false) {
      eraseMode = on && removing;
      document.body.classList.toggle("highlight-mode", on);
      document.body.classList.toggle("highlight-erase-mode", eraseMode);
      start.setAttribute("aria-pressed", String(on && !eraseMode));
      erase.setAttribute("aria-pressed", String(eraseMode));
      document.querySelector('[data-reader-command="startHighlight"]').setAttribute("aria-pressed", String(on));
      if (on) onStart();
      if (!on || eraseMode) document.getSelection()?.removeAllRanges();
      refresh(book);
      updateSelection();
    }
    start.addEventListener("click", () => setMode(!document.body.classList.contains("highlight-mode")));
    erase.addEventListener("click", () => setMode(!eraseMode, true));
    function eraseMark(event) {
      if (!eraseMode || (event.type === "keydown" && !["Enter", " "].includes(event.key))) return;
      const mark = event.target.closest(".half .saved-highlight");
      if (!mark) return;
      event.preventDefault();
      apply(true, [markedPart(mark)]);
    }
    book.addEventListener("click", eraseMark);
    book.addEventListener("keydown", eraseMark);
    document.querySelector("#doneHighlight").addEventListener("click", () => setMode(false));
    document.addEventListener("selectionchange", () => {
      if (document.body.classList.contains("highlight-mode")) updateSelection();
    });
    for (const button of [...colorButtons, paint, noteSelection, clear]) {
      button.addEventListener("pointerdown", event => event.preventDefault());
    }
    colorButtons.forEach(button => {
      button.addEventListener("click", () => {
        selectedColor = button.dataset.highlightColor;
        colorButtons.forEach(option =>
          option.setAttribute("aria-pressed", String(option === button))
        );
        updateSelection(`Đã chọn màu ${button.getAttribute("aria-label")?.replace("Màu ", "").toLowerCase()}.`);
      });
    });
    paint.addEventListener("click", () => apply(false));
    noteSelection.addEventListener("click", () => {
      const text = document.getSelection()?.toString().replace(/\s+/g, " ").trim();
      if (!text) {
        updateSelection("Hãy chọn đoạn chữ cần ghi chú.");
        return;
      }
      if (onNote(text, selected.map(part => part.key)) === false) return;
      setMode(false);
    });
    clear.addEventListener("click", () => {
      const marks = visibleMarks().map(markedPart);
      if (eraseMode) return apply(true, marks);
      if (selected.length) return apply(true);
      const latest = lastPainted.filter(part => marks.some(mark => mark.key === part.key && mark.from < part.to && mark.to > part.from));
      if (latest.length) return apply(true, latest);
      setMode(true, true);
    });
    return {
      refresh,
      update: () => {
        if (document.body.classList.contains("highlight-mode")) updateSelection();
      },
      close: () => setMode(false)
    };
  };
})();
