(() => {
  "use strict";
  const dictionary = "https://vi.wiktionary.org";
  const encyclopedia = "https://vi.wikipedia.org";
  const slug = term => encodeURIComponent(term.replaceAll(" ", "_"));
  const articleUrl = (base, term) => `${base}/wiki/${slug(term)}`;
  const types = /^(Danh từ|Động từ|Tính từ|Phó từ|Đại từ|Trạng từ|Trợ từ|Giới từ|Liên từ|Thán từ|Số từ|Lượng từ|Từ loại|Hình vị|Thành ngữ|Tục ngữ|Cụm từ|Từ nguyên|Định nghĩa|Ý nghĩa|Tiền tố|Hậu tố|Danh ngữ|Định ngữ)(?:\s\d+)?$/i;

  async function fetchPage(url, signal, asText = false) {
    const response = await fetch(url, { signal, credentials: "omit" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Nguồn tra cứu chưa phản hồi.");
    return asText ? response.text() : response.json();
  }

  async function lookUpDictionary(term, signal) {
    const html = await fetchPage(`${dictionary}/w/rest.php/v1/page/${slug(term.toLocaleLowerCase("vi"))}/html`, signal, true);
    if (!html) return null;
    const page = new DOMParser().parseFromString(html, "text/html");
    const language = [...page.querySelectorAll("h2")].find(heading => heading.textContent.trim() === "Tiếng Việt");
    if (!language) return null;
    const sections = [];
    for (const heading of language.parentElement.querySelectorAll("h3, h4, h5")) {
      const type = heading.textContent.trim();
      if (!types.test(type)) continue;
      const definitions = [...heading.parentElement.querySelectorAll(":scope > ol > li")].slice(0, 8).map(item => {
        const definition = item.cloneNode(true);
        definition.querySelectorAll("dl, ul, ol, sup, .mw-ref").forEach(node => node.remove());
        return definition.textContent.replace(/\s+/g, " ").trim();
      }).filter(Boolean);
      if (definitions.length) sections.push({ type, definitions });
    }
    return sections.length ? { title: term.toLocaleLowerCase("vi"), sections, url: articleUrl(dictionary, term.toLocaleLowerCase("vi")) } : null;
  }

  async function search(base, term, signal) {
    const data = await fetchPage(`${base}/w/rest.php/v1/search/page?q=${encodeURIComponent(term)}&limit=5`, signal);
    return (data?.pages || []).filter(page => !page.key.includes(":")).map(page => ({
      title: page.title, key: page.key, url: articleUrl(base, page.key)
    }));
  }

  async function lookup(term, signal) {
    const [words, articles, related] = await Promise.allSettled([
      lookUpDictionary(term, signal), search(encyclopedia, term, signal), search(dictionary, term, signal)
    ]);
    const wikipedia = articles.value || [];
    let summary = null;
    if (wikipedia[0]) {
      try {
        const page = await fetchPage(`${encyclopedia}/api/rest_v1/page/summary/${slug(wikipedia[0].key)}`, signal);
        if (page?.extract && page.type !== "disambiguation") summary = {
          ...wikipedia[0], extract: page.extract, related: page.title.localeCompare(term, "vi", { sensitivity: "base" }) !== 0
        };
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }
    return {
      word: words.value,
      summary,
      articles: wikipedia.filter(page => page.key !== summary?.key),
      related: (related.value || []).filter(page => page.url !== words.value?.url),
      failed: [words, articles, related].every(result => result.status === "rejected")
    };
  }
  window.VNPT_LOOKUP = { lookup };
})();
