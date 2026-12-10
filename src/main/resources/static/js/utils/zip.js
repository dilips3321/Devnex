/* DEVNEX — ZIP import / export */
(function () {
  "use strict";
  const NS = (window.Devnex = window.Devnex || {});
  const { uid } = NS.dom;

  const CDN = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
  let loading = null;

  function loadJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      // Monaco installs an AMD loader. JSZip's UMD build would register as an
      // AMD module instead of exposing window.JSZip, so hide define() while the
      // script executes and restore it immediately afterwards.
      const amd = window.define && window.define.amd ? window.define : null;
      if (amd) window.define = undefined;
      const restore = () => {
        if (amd) window.define = amd;
      };
      const script = document.createElement("script");
      script.src = CDN;
      script.async = true;
      script.onload = () => {
        restore();
        if (window.JSZip) {
          resolve(window.JSZip);
        } else {
          loading = null;
          reject(new Error("JSZip failed to initialise."));
        }
      };
      script.onerror = () => {
        restore();
        loading = null;
        reject(new Error("Could not load JSZip. Check your network connection."));
      };
      document.head.appendChild(script);
    });
    return loading;
  }

  const BINARY_EXT = new Set([
    "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "avif", "pdf",
    "zip", "gz", "woff", "woff2", "ttf", "otf", "mp3", "mp4", "wav", "wasm",
  ]);

  async function exportProject(project, opts) {
    const JSZip = await loadJSZip();
    const zip = new JSZip();
    const rootName = NS.format.safeFilename(project.name);
    const root = opts && opts.flat ? zip : zip.folder(rootName);

    const folders = {};
    (project.files || []).forEach((node) => {
      if (node.type === "folder") {
        const path = NS.tree.pathOf(project, node);
        folders[node.id] = path;
        root.folder(path);
      }
    });

    (project.files || []).forEach((node) => {
      if (node.type !== "file") return;
      const path = NS.tree.pathOf(project, node);
      root.file(path, node.content == null ? "" : node.content);
    });

    // Keep empty directories
    Object.values(folders).forEach((path) => root.folder(path));

    const blob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });
    NS.dom.download(blob, rootName + ".zip");
    return blob;
  }

  async function importZip(file) {
    const JSZip = await loadJSZip();
    const zip = await JSZip.loadAsync(file);
    const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir && !name.startsWith("__MACOSX/"));
    if (!entries.length) throw new Error("The archive does not contain any files.");

    const project = NS.tree.makeProject(file.name.replace(/\.zip$/i, "") || "Imported project", "Imported from " + file.name);
    const folderMap = new Map();
    const skipped = [];

    function ensureFolder(path) {
      if (!path) return null;
      const clean = path.replace(/^\/+|\/+$/g, "");
      if (!clean) return null;
      if (folderMap.has(clean)) return folderMap.get(clean);
      const segments = clean.split("/");
      let parentId = null;
      let currentPath = "";
      segments.forEach((segment) => {
        currentPath = currentPath ? currentPath + "/" + segment : segment;
        if (folderMap.has(currentPath)) {
          parentId = folderMap.get(currentPath).id;
          return;
        }
        const folder = NS.tree.makeFolder(segment, parentId);
        project.files.push(folder);
        folderMap.set(currentPath, folder);
        parentId = folder.id;
      });
      return folderMap.get(clean);
    }

    // Strip a single shared root folder when every entry lives inside it.
    let sharedRoot = null;
    const roots = new Set(entries.map((name) => name.split("/")[0]));
    if (roots.size === 1) {
      const only = Array.from(roots)[0];
      const hasRootFile = entries.some((name) => name === only);
      if (!hasRootFile && entries.every((name) => name.startsWith(only + "/"))) sharedRoot = only + "/";
    }

    for (const name of entries) {
      const relative = sharedRoot && name.startsWith(sharedRoot) ? name.slice(sharedRoot.length) : name;
      if (!relative) continue;
      const ext = NS.languages.extOf(relative).toLowerCase();
      if (BINARY_EXT.has(ext)) {
        skipped.push(relative);
        continue;
      }
      const segments = relative.split("/");
      const filename = segments.pop();
      const folder = ensureFolder(segments.join("/"));
      const content = await zip.files[name].async("string");
      const node = NS.tree.makeFile(filename, content, folder ? folder.id : null);
      project.files.push(node);
    }

    if (!project.files.length) throw new Error("No readable text files were found in the archive.");
    return { project, skipped };
  }

  async function readFilesAsText(fileList) {
    const files = Array.from(fileList || []);
    const results = [];
    for (const file of files) {
      const ext = NS.languages.extOf(file.name).toLowerCase();
      if (BINARY_EXT.has(ext)) {
        results.push({ file, skipped: true });
        continue;
      }
      const text = await file.text();
      results.push({ file, text, skipped: false, path: file.webkitRelativePath || "" });
    }
    return results;
  }

  NS.zip = { exportProject, importZip, readFilesAsText, loadJSZip, BINARY_EXT };
})();
