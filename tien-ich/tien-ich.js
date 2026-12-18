(() => {
  "use strict";

  const { glossary, places, soundtracks } = window.VNPT_REFERENCE;
  const dialog = document.querySelector("#utilityDialog");
  const body = document.querySelector("#utilityBody");
  const title = document.querySelector("#utilityTitle");
  const player = document.querySelector("#backgroundSound");
  const shortcut = document.querySelector("#soundShortcut");
  const normal = text => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim();
  const editorial = window.VNPT_EDITORIAL;
  const esc = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const jumpTo = (chapter, label) => `<button class="utility-jump" type="button" data-utility-chapter="${esc(chapter)}">Đến mục ${esc(editorial.modernize(label))}</button>`;
  const sourceMarkup = sources => `<ul class="utility-sources">${sources.map(source =>
    `<li><a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.label)}</a></li>`
  ).join("")}</ul>`;

  let currentTrack = null;
  let atlas = null;
  let utilityRevision = 0;
  let dictionaryRequest = null;
  const scriptLoads = new Map();

  function loadScript(path) {
    if (!scriptLoads.has(path)) {
      const loading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = path;
        script.addEventListener("load", resolve, { once: true });
        script.addEventListener("error", () => { script.remove(); reject(new Error(path)); }, { once: true });
        document.head.append(script);
      });
      scriptLoads.set(path, loading);
      loading.catch(() => scriptLoads.delete(path));
    }
    return scriptLoads.get(path);
  }

  function openDictionary() {
    title.textContent = "Từ điển từ cổ và điển tích";
    body.innerHTML = `<form class="dictionary-search">
      <label for="termSearch">Tra từ, thành ngữ hoặc điển tích</label>
      <div class="dictionary-field">
        <input id="termSearch" type="search" maxlength="100" placeholder="Ví dụ: sêu, giậu, Tết Đoan Ngọ" autocomplete="off">
        <button class="utility-jump" type="submit">Tra từ</button>
      </div>
    </form>
    <div class="dictionary-index" id="termIndex" aria-label="Mục từ trong sách"></div>
    <article class="utility-entry" id="termDetail"></article>
    <section class="dictionary-online utility-entry" id="termOnline" aria-label="Kết quả tra cứu trực tuyến" aria-live="polite"></section>`;
    const search = body.querySelector("#termSearch");
    const index = body.querySelector("#termIndex");
    const detail = body.querySelector("#termDetail");
    const online = body.querySelector("#termOnline");
    let selected = glossary[0];
    const display = () => {
      const query = normal(search.value);
      const terms = glossary.filter(entry => normal(`${entry.term} ${entry.tag} ${entry.chapterTitle}`).includes(query));
      if (!terms.includes(selected)) selected = terms[0];
      index.innerHTML = terms.map(entry =>
        `<button type="button" data-term="${glossary.indexOf(entry)}" aria-pressed="${entry === selected}">${esc(entry.term)}</button>`).join("");
      detail.innerHTML = selected ? `
        <div class="utility-category">${esc(selected.tag)}</div>
        <h3>${esc(selected.term)}</h3>
        <p>${esc(selected.meaning)}</p>
        <blockquote>${esc(selected.quote)}</blockquote>
        ${jumpTo(selected.chapter, selected.chapterTitle)}
        ${sourceMarkup(selected.sources)}
      ` : '';
    };
    search.addEventListener("input", () => {
      dictionaryRequest?.abort();
      online.replaceChildren();
      display();
    });
    search.form.addEventListener("submit", async event => {
      event.preventDefault();
      const term = search.value.trim().replace(/\s+/g, " ");
      if (!term) return;
      dictionaryRequest?.abort();
      const controller = new AbortController();
      dictionaryRequest = controller;
      online.innerHTML = '<p role="status">Đang tra Wiktionary và Wikipedia tiếng Việt…</p>';
      const timer = setTimeout(() => controller.abort("timeout"), 10000);
      try {
        await loadScript("tien-ich/tra-cuu.js");
        const result = await window.VNPT_LOOKUP.lookup(term, controller.signal);
        if (controller.signal.aborted) return;
        const links = (entries, label) => entries.length ? `<p class="lookup-note">${label}</p>${sourceMarkup(entries.map(item => ({ label: item.title, url: item.url })))}` : "";
        const definition = result.word ? `<section><div class="utility-category">Wiktionary tiếng Việt</div><h3>${esc(result.word.title)}</h3>
          ${result.word.sections.map(section => `<h4>${esc(section.type)}</h4><ol>${section.definitions.map(text => `<li>${esc(text)}</li>`).join("")}</ol>`).join("")}
          ${sourceMarkup([{ label: "Xem mục từ và nguồn trên Wiktionary", url: result.word.url }])}</section>` : "";
        const summary = result.summary ? `<section><div class="utility-category">${result.summary.related ? "Bài viết liên quan" : "Wikipedia tiếng Việt"}</div><h3>${esc(result.summary.title)}</h3>
          <p>${esc(result.summary.extract)}</p>${sourceMarkup([{ label: "Xem bài viết và nguồn trên Wikipedia", url: result.summary.url }])}</section>` : "";
        online.innerHTML = definition + summary + links(result.related, "Mục từ gợi ý trên Wiktionary") + links(result.articles, "Bài viết gợi ý trên Wikipedia") ||
          (result.failed ? "<p>Chưa kết nối được nguồn tra cứu. Bạn có thể thử lại.</p>" : "<p>Chưa tìm thấy mục phù hợp trong hai nguồn. Bạn có thể thử một cách viết khác.</p>");
      } catch (_) {
        if (!controller.signal.aborted) online.innerHTML = "<p>Chưa mở được tra cứu trực tuyến. Bạn có thể thử lại.</p>";
      } finally {
        clearTimeout(timer);
        if (controller.signal.reason === "timeout") online.innerHTML = "<p>Nguồn tra cứu phản hồi chậm. Bạn có thể thử lại.</p>";
      }
    });
    index.addEventListener("click", event => {
      const button = event.target.closest("[data-term]");
      if (!button) return;
      selected = glossary[Number(button.dataset.term)];
      display();
      index.querySelector(`[data-term="${button.dataset.term}"]`)?.focus();
    });
    display();
  }

  async function openMap(revision) {
    title.textContent = "Bản đồ phong tục 3D";
    body.innerHTML = `<div class="atlas-layout">
      <div class="atlas-view">
        <div class="atlas-canvas" id="atlasCanvas">
          <p class="atlas-status" role="status">Đang mở địa hình…</p>
        </div>
        <div class="atlas-controls" aria-label="Điều khiển bản đồ">
          <button type="button" data-map-zoom="0.78" aria-label="Phóng to bản đồ">+</button>
          <button type="button" data-map-zoom="1.28" aria-label="Thu nhỏ bản đồ">−</button>
          <button type="button" data-map-reset>Toàn cảnh</button>
        </div>
        <p class="atlas-hint">Chọn một mốc để đọc đoạn liên quan trong sách, xem ảnh tại chỗ hoặc khám phá toàn cảnh 3D.</p>
      </div>
      <div>
        <div class="atlas-index" aria-label="Địa điểm trong sách"></div>
        <article class="utility-entry" id="atlasDetail"></article>
      </div>
    </div>
    <p class="atlas-credit">Độ cao được phóng đại để dễ quan sát. Dữ liệu <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>, đường bờ và ranh giới tham khảo <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>.</p>`;
    const host = body.querySelector("#atlasCanvas");
    const index = body.querySelector(".atlas-index");
    const detail = body.querySelector("#atlasDetail");
    const currentChapter = document.body.dataset.readerChapter;
    const orderedPlaces = [...places].sort((a, b) => Number(b.chapter === currentChapter) - Number(a.chapter === currentChapter));
    let selected = orderedPlaces[0];
    const loadTerrain = () => Promise.all([
      loadScript("tien-ich/dia-hinh-dia-diem.js"),
      loadScript("tien-ich/thu-vien/three.min.js").then(() => loadScript("tien-ich/thu-vien/OrbitControls.js"))
    ]);
    index.innerHTML = orderedPlaces.map(place =>
      `<button type="button" data-place="${esc(place.id)}" data-current-chapter="${place.chapter === currentChapter}">${esc(place.title)}</button>`).join("");
    const select = (id, focus = false) => {
      selected = places.find(place => place.id === id) || places[0];
      index.querySelectorAll("[data-place]").forEach(button => button.setAttribute("aria-pressed", button.dataset.place === selected.id));
      atlas?.mark(selected.id);
      if (focus) atlas?.focus(selected.id);
      const photo = window.VNPT_ATLAS_PHOTOS[selected.id];
      detail.innerHTML = `<div class="utility-category">${esc(selected.area)}</div>
        <h3>${esc(selected.title)}</h3>
        <section class="atlas-book-context" aria-label="Liên hệ nội dung sách">
          <h4>Trong sách · ${esc(editorial.modernize(selected.chapterTitle))}</h4>
          <p>${esc(selected.context)}</p>
          <blockquote>${esc(editorial.modernize(selected.quote))}</blockquote>
          <button type="button" class="utility-jump" data-utility-chapter="${esc(selected.chapter)}" data-utility-place="${esc(selected.id)}">Đọc đoạn này trong sách</button>
        </section>
        <div class="atlas-scene">
          <figure>
            <button class="atlas-photo-open" type="button" data-atlas-view="${photo.panorama ? "ground" : "air"}"
                aria-label="${photo.panorama ? "Xem ảnh 360° tại chỗ" : "Xem toàn cảnh 3D từ trên cao"} · ${esc(selected.title)}">
              <img src="${esc(photo.src)}" alt="${esc(photo.caption)}" decoding="async">
              <span class="atlas-photo-action" aria-hidden="true">↻ ${photo.panorama ? "Ảnh 360° tại chỗ" : "Xoay 3D từ trên cao"}</span>
            </button>
            <figcaption>${esc(photo.caption)} · <a href="${esc(photo.url)}" target="_blank" rel="noopener">${esc(photo.artist || "Wikimedia Commons")}</a> ·
              ${photo.licenseUrl ? `<a href="${esc(photo.licenseUrl)}" target="_blank" rel="noopener">${esc(photo.license)}</a>` : esc(photo.license)}</figcaption>
          </figure>
          <div class="atlas-controls atlas-scenic-actions">
            ${photo.panorama ? '<button class="utility-jump" type="button" data-atlas-view="ground">Ảnh 360° tại chỗ</button>' : ""}
            <button class="utility-jump" type="button" data-atlas-view="air">Toàn cảnh 3D từ trên cao</button>
          </div>
        </div>
        <div class="atlas-controls">
          <button type="button" data-map-focus ${atlas ? "" : "disabled"}>Phóng tới điểm</button>
        </div>
        ${sourceMarkup(selected.sources)}`;
    };
    index.addEventListener("click", event => {
      const button = event.target.closest("[data-place]");
      if (button) select(button.dataset.place, true);
    });
    body.querySelector(".atlas-layout").addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.mapZoom) atlas?.zoom(Number(button.dataset.mapZoom));
      if (button.hasAttribute("data-map-reset")) atlas?.reset();
      if (button.hasAttribute("data-map-focus")) atlas?.focus(selected.id);
      if (button.dataset.atlasView) {
        window.VNPT_OPEN_ATLAS_VIEWER(selected, window.VNPT_ATLAS_PHOTOS[selected.id].panorama, button.dataset.atlasView, loadTerrain);
      }
    });
    select(selected.id);
    try {
      await Promise.all([
        loadScript("tien-ich/dia-hinh.js"),
        loadScript("tien-ich/ban-do.js"),
        loadScript("tien-ich/thu-vien/three.min.js").then(() => loadScript("tien-ich/thu-vien/OrbitControls.js"))
      ]);
      if (revision !== utilityRevision || !dialog.open) return;
      atlas = window.VNPT_CREATE_ATLAS(host, places, id => select(id, true));
      host.querySelector(".atlas-status").remove();
      atlas.mark(selected.id);
      if (selected !== places[0]) atlas.focus(selected.id);
      detail.querySelector("[data-map-focus]").disabled = false;
    } catch (_) {
      if (revision === utilityRevision) {
        host.querySelector(".atlas-status").textContent = "Thiết bị chưa mở được địa hình 3D. Bạn vẫn có thể chọn địa điểm và xem nguồn.";
      }
    }
  }

  player.volume = .24;
  function refreshSound() {
    const playing = !player.paused;
    shortcut.hidden = !playing;
    const status = body.querySelector("#soundStatus");
    if (status) status.textContent = currentTrack ? `${playing ? "Đang phát" : "Đã tạm dừng"} · ${currentTrack.title}` : "Chưa phát nhạc nền";
    body.querySelectorAll("[data-track]").forEach(button => {
      const active = button.dataset.track === currentTrack?.id;
      button.setAttribute("aria-pressed", String(active && playing));
      button.querySelector(".track-action").textContent = active && playing ? "Tạm dừng" : "Phát";
    });
  }
  player.addEventListener("play", refreshSound);
  player.addEventListener("pause", refreshSound);
  shortcut.addEventListener("click", () => player.pause());

  function openSound() {
    title.textContent = "Âm thanh nền";
    body.innerHTML = `<p class="sound-credit">Năm bản nhạc không lời với tiếng đàn gảy, sáo trúc và piano nhẹ.</p>
      <p id="soundStatus" class="sound-status" role="status"></p>
      <div class="sound-list">${soundtracks.map(track =>
        `<button type="button" data-track="${esc(track.id)}" aria-pressed="false"><span class="sound-name"><b>${esc(track.title)}</b><small>${esc(track.instrument)}</small></span><span class="track-action">Phát</span></button>`
      ).join("")}</div>
      <label class="sound-volume">Âm lượng <input type="range" min="0" max="1" step=".05" value="${player.volume}"></label>`;
    body.querySelector(".sound-volume input").addEventListener("input", event => {
      player.volume = Number(event.target.value);
    });
    body.querySelector(".sound-list").addEventListener("click", async event => {
      const button = event.target.closest("[data-track]");
      if (!button) return;
      const track = soundtracks.find(item => item.id === button.dataset.track);
      if (currentTrack?.id === track.id && !player.paused) {
        player.pause();
        return;
      }
      if (currentTrack?.id !== track.id) {
        currentTrack = track;
        player.src = track.src;
      }
      try { await player.play(); }
      catch (_) {
        const status = body.querySelector("#soundStatus");
        if (status) status.textContent = "Chưa phát được bản nhạc. Bấm Phát để thử lại.";
      }
    });
    refreshSound();
  }

  document.querySelectorAll("[data-utility]").forEach(button => {
    button.addEventListener("click", () => {
      const current = ++utilityRevision;
      dialog.classList.toggle("atlas-dialog", button.dataset.utility === "map");
      if (button.dataset.utility === "dictionary") openDictionary();
      if (button.dataset.utility === "sound") openSound();
      dialog.showModal();
      if (button.dataset.utility === "map") openMap(current);
    });
  });

  body.addEventListener("click", event => {
    const button = event.target.closest("[data-utility-chapter]");
    if (!button) return;
    dialog.close();
    document.dispatchEvent(new CustomEvent("vnpt-jump-to-chapter", {
      detail: { chapter: button.dataset.utilityChapter, place: button.dataset.utilityPlace }
    }));
  });
  dialog.addEventListener("close", () => {
    utilityRevision++;
    dictionaryRequest?.abort();
    atlas?.destroy();
    atlas = null;
    body.replaceChildren();
  });
})();
