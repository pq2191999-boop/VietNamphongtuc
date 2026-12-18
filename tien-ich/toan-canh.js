(() => {
  "use strict";
  const viewer = document.querySelector("#atlasViewer");
  const shell = viewer.querySelector(".view-shell");
  const view = viewer.querySelector(".view-scene");
  const title = viewer.querySelector("#atlasViewerTitle");
  const caption = viewer.querySelector(".view-credit");
  const tools = viewer.querySelector(".view-modes");
  const ground = tools.querySelector('[data-air-mode="ground"]');
  const air = tools.querySelector('[data-air-mode="air"]');
  const expand = viewer.querySelector("[data-view-expand]");
  const reset = viewer.querySelector("[data-view-reset]");
  const approach = viewer.querySelector("[data-view-approach]");
  const rotateControls = [...viewer.querySelectorAll("[data-view-rotate]")];
  function toggleOrbitControls(show) {
    reset.hidden = !show;
    approach.hidden = !show;
    rotateControls.forEach(button => { button.hidden = !show; });
  }
  const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer";
  let session = 0;
  let current;
  let scene3d;

  function imageryUrl(extent) {
    return esri + "/export?" + new URLSearchParams({
      bbox: extent.join(","), bboxSR: "4326", imageSR: "4326", size: "840,840", format: "jpg", f: "image"
    });
  }

  function makeCredit(text, links) {
    caption.textContent = text;
    for (const [label, url] of links) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = label;
      caption.append(" · ", link);
    }
  }

  function makeAerial(host, site, relief, image) {
    const THREE = window.THREE;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    renderer.setClearColor("#182522");
    renderer.outputEncoding = THREE.sRGBEncoding;
    host.replaceChildren(renderer.domElement);
    renderer.domElement.setAttribute("aria-label", "Địa hình ba chiều phủ ảnh vệ tinh");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(43, 1, .08, 120);
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 1.4;
    controls.maxDistance = 22;
    controls.minPolarAngle = .03;
    controls.maxPolarAngle = Math.PI * .47;

    const size = 10;
    const texture = new THREE.Texture(image);
    texture.encoding = THREE.sRGBEncoding;
    texture.needsUpdate = true;
    texture.anisotropy = Math.min(6, renderer.capabilities.getMaxAnisotropy());
    const mesh = new THREE.PlaneGeometry(size, size, relief.grid, relief.grid);
    mesh.rotateX(-Math.PI / 2);
    const points = mesh.attributes.position;
    const base = Math.min(...site.height);
    for (let i = 0; i < points.count; i++) points.setY(i, (site.height[i] - base) / relief.width * size * 1.4);
    mesh.computeVertexNormals();
    const surface = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(mesh, surface));

    const center = Math.floor(site.height.length / 2);
    const height = (site.height[center] - base) / relief.width * size * 1.4;
    const markerGeometry = new THREE.SphereGeometry(.095, 16, 10);
    const markerMaterial = new THREE.MeshBasicMaterial({ color: "#e38455" });
    const marker = new THREE.Mesh(markerGeometry, markerMaterial);
    marker.position.set(0, height + .15, 0);
    scene.add(marker);

    let flight = 0;
    let inset = null;
    let loadDetail = null;
    let disposed = false;
    function render() {
      const distance = camera.position.distanceTo(controls.target);
      const sizeAtDistance = THREE.MathUtils.clamp(distance / 11, .26, 1);
      marker.scale.setScalar(sizeAtDistance);
      marker.position.y = height + .15 * sizeAtDistance;
      if (inset) inset.visible = distance < 4.6;
      renderer.render(scene, camera);
    }
    function cancelFlight() {
      cancelAnimationFrame(flight);
      flight = 0;
    }
    function resetCamera() {
      cancelFlight();
      controls.target.set(0, height, 0);
      camera.position.set(3.6, 9.4, 8.5);
      controls.update();
      render();
    }
    function resize() {
      if (!host.clientWidth || !host.clientHeight) return;
      renderer.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      render();
    }
    function enhanceCloseView() {
      if (loadDetail) return;
      const [west, south, east, north] = site.bbox;
      const margin = .375;
      const deltaX = (east - west) * margin;
      const deltaY = (north - south) * margin;
      const detailImage = new Image();
      detailImage.crossOrigin = "anonymous";
      detailImage.src = imageryUrl([west + deltaX, south + deltaY, east - deltaX, north - deltaY]);
      loadDetail = detailImage.decode().then(() => {
        if (disposed) return;
        const steps = relief.grid / 4;
        const detailMesh = new THREE.PlaneGeometry(size / 4, size / 4, steps, steps);
        detailMesh.rotateX(-Math.PI / 2);
        const vertices = detailMesh.attributes.position;
        const row = relief.grid + 1;
        const start = Math.round(relief.grid * margin);
        for (let i = 0; i < vertices.count; i++) {
          const x = start + i % (steps + 1);
          const z = start + Math.floor(i / (steps + 1));
          vertices.setY(i, points.getY(z * row + x) + .001);
        }
        const detailTexture = new THREE.Texture(detailImage);
        detailTexture.encoding = THREE.sRGBEncoding;
        detailTexture.anisotropy = texture.anisotropy;
        detailTexture.needsUpdate = true;
        const detailSurface = new THREE.MeshBasicMaterial({ map: detailTexture, side: THREE.DoubleSide });
        inset = new THREE.Mesh(detailMesh, detailSurface);
        scene.add(inset);
        render();
      }).catch(() => { loadDetail = null; });
    }

    function zoomToPlace() {
      cancelFlight();
      enhanceCloseView();
      const from = camera.position.clone();
      const to = from.clone().sub(controls.target).setLength(1.65).add(controls.target);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        camera.position.copy(to);
        controls.update();
        render();
        return;
      }
      const started = performance.now();
      function animate(now) {
        const progress = Math.min(Math.max((now - started) / 630, 0), 1);
        camera.position.lerpVectors(from, to, progress * progress * (3 - 2 * progress));
        controls.update();
        render();
        flight = progress < 1 ? requestAnimationFrame(animate) : 0;
      }
      flight = requestAnimationFrame(animate);
    }

    controls.addEventListener("change", render);
    controls.addEventListener("start", cancelFlight);
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resetCamera();
    resize();
    return {
      reset: resetCamera,
      approach: zoomToPlace,
      rotate(degrees) {
        cancelFlight();
        const axis = new THREE.Vector3(0, 1, 0);
        camera.position.sub(controls.target).applyAxisAngle(axis, THREE.MathUtils.degToRad(degrees)).add(controls.target);
        controls.update();
        render();
      },
      destroy() {
        disposed = true;
        cancelFlight();
        observer.disconnect();
        if (inset) {
          inset.geometry.dispose();
          inset.material.map.dispose();
          inset.material.dispose();
        }
        controls.dispose();
        mesh.dispose();
        surface.dispose();
        texture.dispose();
        markerGeometry.dispose();
        markerMaterial.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      }
    };
  }

  function streetView(photo) {
    const frame = document.createElement("iframe");
    const params = new URLSearchParams({
      layer: "c", cbll: photo.coordinates, cbp: `12,${photo.heading},0,0,0`, output: "svembed", hl: "vi"
    });
    frame.title = `Ảnh 360° · ${photo.caption}`;
    frame.src = `https://www.google.com/maps?${params}`;
    frame.allowFullscreen = true;
    view.append(frame);
    makeCredit(photo.caption, [["Google Street View", photo.url]]);
  }

  async function aerialView(place, revision) {
    const loading = document.createElement("p");
    loading.className = "view-status";
    loading.setAttribute("role", "status");
    loading.textContent = "Đang mở ảnh vệ tinh…";
    view.append(loading);
    makeCredit("Ảnh vệ tinh phủ lên địa hình, độ cao được phóng đại nhẹ", [
      ["Esri World Imagery · Maxar, Earthstar Geographics, GIS User Community", esri],
      ["Terrain Tiles", "https://registry.opendata.aws/terrain-tiles/"]
    ]);

    let image;
    try {
      await current.loadTerrain();
      if (revision !== session || !viewer.open) return;
      const relief = window.VNPT_LOCAL_RELIEF;
      const site = relief.places[place.id];
      image = new Image();
      image.crossOrigin = "anonymous";
      image.src = imageryUrl(site.bbox);
      image.alt = `Ảnh vệ tinh của ${place.title}`;
      await image.decode();
      if (revision !== session || !viewer.open) return;
      scene3d = makeAerial(view, site, relief, image);
      toggleOrbitControls(true);
    } catch (_) {
      if (revision !== session || !viewer.open) return;
      if (image?.naturalWidth) {
        view.replaceChildren(image);
        makeCredit("Ảnh vệ tinh nhìn từ trên cao", [["Esri World Imagery", esri]]);
      } else {
        loading.textContent = "Ảnh vệ tinh chưa tải được. Kiểm tra kết nối rồi bấm “Từ trên cao” để thử lại.";
      }
    }
  }

  function setMode(mode) {
    const revision = ++session;
    scene3d?.destroy();
    scene3d = null;
    view.replaceChildren();
    toggleOrbitControls(false);
    ground.setAttribute("aria-pressed", String(mode === "ground"));
    air.setAttribute("aria-pressed", String(mode === "air"));
    if (mode === "ground" && current.photo) streetView(current.photo);
    else aerialView(current.place, revision);
  }

  viewer.querySelector("[data-view-close]").addEventListener("click", () => {
    if (document.fullscreenElement === shell) document.exitFullscreen().catch(() => {});
    viewer.close();
  });
  reset.addEventListener("click", () => scene3d?.reset());
  approach.addEventListener("click", () => scene3d?.approach());
  rotateControls.forEach(button => button.addEventListener("click", () => scene3d?.rotate(Number(button.dataset.viewRotate))));
  tools.addEventListener("click", event => {
    const button = event.target.closest("[data-air-mode]");
    if (button) setMode(button.dataset.airMode);
  });
  expand.addEventListener("click", async () => {
    if (viewer.classList.contains("is-expanded")) {
      viewer.classList.remove("is-expanded");
      if (document.fullscreenElement === shell) await document.exitFullscreen().catch(() => {});
    } else {
      viewer.classList.add("is-expanded");
      if (shell.requestFullscreen) await shell.requestFullscreen().catch(() => {});
    }
    expand.textContent = viewer.classList.contains("is-expanded") ? "Thu nhỏ" : "Toàn màn hình";
  });
  document.addEventListener("fullscreenchange", () => {
    if (!viewer.open || document.fullscreenElement) return;
    viewer.classList.remove("is-expanded");
    expand.textContent = "Toàn màn hình";
  });
  viewer.addEventListener("close", () => {
    session++;
    current = null;
    scene3d?.destroy();
    scene3d = null;
    view.replaceChildren();
    viewer.classList.remove("is-expanded");
    expand.textContent = "Toàn màn hình";
  });

  window.VNPT_OPEN_ATLAS_VIEWER = (place, photo, mode, loadTerrain) => {
    current = { place, photo, loadTerrain };
    title.textContent = place.title;
    ground.hidden = !photo;
    viewer.showModal();
    setMode(mode);
  };
  window.VNPT_CLOSE_ATLAS_VIEWER = () => { if (viewer.open) viewer.close(); };
})();
