(() => {
  "use strict";

  window.VNPT_CREATE_ATLAS = function createAtlas(host, places, selectPlace) {
    const THREE = window.THREE;
    const data = window.VNPT_TERRAIN;
    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = .83;
    host.prepend(renderer.domElement);
    renderer.domElement.setAttribute("aria-label", "Bản đồ địa hình ba chiều");
    const camera = new THREE.PerspectiveCamera(45, 1, .1, 120);
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.minDistance = 1.1;
    controls.maxDistance = 44;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minPolarAngle = .19;
    controls.enableDamping = false;

    const width = 9.4;
    const depth = 15.1;
    const gridWidth = data.nx + 1;
    const highland = new THREE.Color("#857855");
    const vietnam = new THREE.Color("#6f956d");
    const neighbor = new THREE.Color("#d1bea0");
    const sea = new THREE.Color("#8eb4b6");
    const vertices = [];
    const colors = [];
    const indices = [];

    function gridHeight(x, z) {
      const gx = THREE.MathUtils.clamp((x / width + .5) * data.nx, 0, data.nx);
      const gz = THREE.MathUtils.clamp((z / depth + .5) * data.ny, 0, data.ny);
      return data.elevation[Math.round(gz) * gridWidth + Math.round(gx)] * .00024;
    }

    function worldPosition(longitude, latitude) {
      const x = ((longitude - data.west) / (data.east - data.west) - .5) * width;
      const z = ((data.north - latitude) / (data.north - data.south) - .5) * depth;
      return new THREE.Vector3(x, gridHeight(x, z), z);
    }

    for (let z = 0; z <= data.ny; z++) {
      for (let x = 0; x <= data.nx; x++) {
        const index = z * gridWidth + x;
        const land = data.land[index];
        const height = data.elevation[index] * .00024;
        vertices.push((x / data.nx - .5) * width, height, (z / data.ny - .5) * depth);
        const color = (land === 2 ? vietnam : land === 1 ? neighbor : sea).clone();
        if (land) color.lerp(highland, Math.min(.73, height * .95));
        colors.push(color.r, color.g, color.b);
        if (x < data.nx && z < data.ny) {
          indices.push(index, index + gridWidth, index + 1,
            index + 1, index + gridWidth, index + gridWidth + 1);
        }
      }
    }

    const terrainGeometry = new THREE.BufferGeometry();
    terrainGeometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    terrainGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    terrainGeometry.setIndex(indices);
    terrainGeometry.computeVertexNormals();
    const terrain = new THREE.Mesh(terrainGeometry, new THREE.MeshPhongMaterial({
      vertexColors: true, shininess: 7, specular: 0x292e24, side: THREE.DoubleSide
    }));
    scene.add(terrain);
    scene.add(new THREE.HemisphereLight(0xfff6dd, 0x8b8e74, .94));
    const light = new THREE.DirectionalLight(0xffedd6, .45);
    light.position.set(-5, 10, -4);
    scene.add(light);

    const boundaryMaterial = new THREE.LineBasicMaterial({ color: 0x42604a, transparent: true, opacity: .64 });
    for (const ring of data.outline) {
      const sections = [];
      let segment = [];
      for (const [longitude, latitude] of ring) {
        if (longitude < data.west || longitude > data.east || latitude < data.south || latitude > data.north) {
          if (segment.length > 1) sections.push(segment);
          segment = [];
          continue;
        }
        const pos = worldPosition(longitude, latitude);
        pos.y += .019;
        segment.push(pos);
      }
      if (segment.length > 1) sections.push(segment);
      sections.forEach(points => scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), boundaryMaterial)));
    }

    const stageLabels = document.createElement("div");
    stageLabels.className = "map-overlays";
    host.append(stageLabels);
    const markers = new Map();
    for (const place of places) {
      const point = worldPosition(place.lon, place.lat);
      point.y += .16;
      const button = document.createElement("button");
      button.className = "map-pin";
      button.type = "button";
      button.title = place.title;
      button.setAttribute("aria-label", place.title);
      button.addEventListener("click", () => selectPlace(place.id));
      const label = document.createElement("span");
      label.textContent = place.title;
      label.setAttribute("aria-hidden", "true");
      button.append(label);
      stageLabels.append(button);
      markers.set(place.id, { point, button });
    }

    function render() {
      renderer.render(scene, camera);
      for (const marker of markers.values()) {
        const projected = marker.point.clone().project(camera);
        marker.button.hidden = Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || projected.z > 1;
        marker.button.style.left = `${(projected.x + 1) * 50}%`;
        marker.button.style.top = `${(1 - projected.y) * 50}%`;
      }
    }

    function reset() {
      controls.target.set(.1, 0, 0);
      camera.position.set(4.2, 12.8, 14.4);
      controls.update();
      render();
    }

    function size() {
      if (!host.clientWidth || !host.clientHeight) return;
      renderer.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      render();
    }
    const resize = new ResizeObserver(size);
    resize.observe(host);
    controls.addEventListener("change", render);
    reset();
    size();

    return {
      mark(id) {
        for (const [key, marker] of markers) {
          marker.button.classList.toggle("is-selected", key === id);
          marker.button.setAttribute("aria-pressed", String(key === id));
        }
      },
      focus(id) {
        const marker = markers.get(id);
        if (!marker) return;
        const point = marker.point;
        controls.target.copy(point);
        camera.position.copy(point).add(new THREE.Vector3(1.6, 3.1, 3.2));
        controls.update();
        render();
      },
      zoom(factor) {
        const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor);
        offset.setLength(THREE.MathUtils.clamp(offset.length(), controls.minDistance, controls.maxDistance));
        camera.position.copy(controls.target).add(offset);
        controls.update();
        render();
      },
      reset,
      destroy() {
        resize.disconnect();
        controls.dispose();
        scene.traverse(object => {
          object.geometry?.dispose();
          object.material?.dispose();
        });
        renderer.dispose();
        renderer.domElement.remove();
        stageLabels.remove();
      }
    };
  };
})();
