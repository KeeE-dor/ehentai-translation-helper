chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "search-eh-chinese-element", title: "搜索此画廊的汉化版", contexts: ["link", "image"], documentUrlPatterns: ["*://exhentai.org/*", "*://e-hentai.org/*"] });
  chrome.contextMenus.create({ id: "search-eh-title-only", title: "仅搜索此画廊标题", contexts: ["link", "image"], documentUrlPatterns: ["*://exhentai.org/*", "*://e-hentai.org/*"] });
  chrome.contextMenus.create({ id: "search-eh-author", title: "👤 搜索该画师 (Artist)", contexts: ["link", "image"], documentUrlPatterns: ["*://exhentai.org/*", "*://e-hentai.org/*"] });
  chrome.contextMenus.create({ id: "search-eh-group", title: "👥 搜索该社团 (Group)", contexts: ["link", "image"], documentUrlPatterns: ["*://exhentai.org/*", "*://e-hentai.org/*"] });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const validMenuIds = ["search-eh-chinese-element", "search-eh-title-only", "search-eh-author", "search-eh-group"];

  if (validMenuIds.includes(info.menuItemId)) {
    chrome.tabs.sendMessage(tab.id, { action: "getRightClickTitle" }, async (response) => {
      if (chrome.runtime.lastError || !response || !response.title) return;
      
      let title = response.title;
      let galleryUrl = response.url;
      
      let coreTitle = title.replace(/\[.*?\]|\(.*?\)|【.*?】|<.*?>/g, '').trim();
      if (!coreTitle) coreTitle = title;
      let noSpaceTitle = coreTitle.replace(/[\s\u3000\u200B-\u200D\uFEFF\xA0]+/g, '');

      // 1. 搜索汉化版：将 language:chinese 放最前面，完美避开单字符报错
      if (info.menuItemId === "search-eh-chinese-element") {
        chrome.tabs.create({ url: `https://exhentai.org/?f_search=${encodeURIComponent("language:chinese " + noSpaceTitle)}` });
        return;
      } 
      // 2. 仅搜索标题
      else if (info.menuItemId === "search-eh-title-only") {
        chrome.tabs.create({ url: `https://exhentai.org/?f_search=${encodeURIComponent(noSpaceTitle)}` });
        return;
      }

      // 3 & 4. 搜索画师或社团：调用官方 API 精准获取罗马音
      let finalQuery = noSpaceTitle; 
      let romajiAuthor = "";
      let romajiGroup = "";

      try {
        if (galleryUrl) {
          const urlMatch = galleryUrl.match(/\/g\/(\d+)\/([a-z0-9]+)/);
          if (urlMatch) {
            const gid = parseInt(urlMatch[1]);
            const gtoken = urlMatch[2];
            const apiHost = galleryUrl.includes('exhentai') ? 'https://exhentai.org/api.php' : 'https://api.e-hentai.org/api.php';
            
            const apiRes = await fetch(apiHost, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ method: "gdata", gidlist: [[gid, gtoken]], namespace: 1 })
            });
            
            const apiData = await apiRes.json();
            if (apiData && apiData.gmetadata && apiData.gmetadata[0] && apiData.gmetadata[0].tags) {
              const tags = apiData.gmetadata[0].tags;
              tags.forEach(tag => {
                if (tag.startsWith('artist:')) romajiAuthor = tag.substring(7);
                if (tag.startsWith('group:')) romajiGroup = tag.substring(6);
              });
            }
          }
        }
      } catch(err) {
        console.error("EH API Error:", err);
      }

      // 如果 API 没抓到，退回正则从标题提取日文保底
      let jpGroup = "", jpAuthor = "";
      if (!romajiAuthor && !romajiGroup) {
        const bracketMatch = title.match(/\[(.*?)\]/);
        if (bracketMatch) {
          const innerText = bracketMatch[1];
          const parenthesisMatch = innerText.match(/(.*?)\((.*?)\)/);
          if (parenthesisMatch) {
            jpGroup = parenthesisMatch[1].trim();
            jpAuthor = parenthesisMatch[2].trim();
          } else {
            jpAuthor = innerText.trim();
            jpGroup = innerText.trim();
          }
        }
      }

      if (info.menuItemId === "search-eh-author") {
        finalQuery = romajiAuthor ? `artist:"${romajiAuthor}"` : (jpAuthor ? `"${jpAuthor}"` : noSpaceTitle);
      } else if (info.menuItemId === "search-eh-group") {
        finalQuery = romajiGroup ? `group:"${romajiGroup}"` : (jpGroup ? `"${jpGroup}"` : noSpaceTitle);
      }

      const searchUrl = `https://exhentai.org/?f_search=${encodeURIComponent(finalQuery)}`;
      chrome.tabs.create({ url: searchUrl });
    });
  }
});