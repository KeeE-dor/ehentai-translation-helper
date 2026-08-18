// ==========================================
// 【优化 2】：本地内存缓存池，防抖防重复请求
// ==========================================
const translationCache = new Map();

// ==========================================
// 辅助函数 1：提取纯净标题，过滤掉注入的标签文字
// ==========================================
function getPureTitle(glink) {
  let clone = glink.cloneNode(true);
  let statusSpan = clone.querySelector('.eh-translation-status');
  if (statusSpan) {
    clone.removeChild(statusSpan);
  }
  return clone.innerText.trim();
}

// ==========================================
// 辅助函数 2：从标题中提取独立的社团和画师名
// ==========================================
function getTagsFromBrackets(title) {
  const matches = [...title.matchAll(/\[(.*?)\]/g)];
  let tags = [];
  
  matches.forEach(m => {
    const content = m[1].trim();
    const parts = content.split(/[\(\),、&]/)
                         .map(s => s.replace(/\s+/g, '').toLowerCase())
                         .filter(s => s.length > 0);
    tags.push(...parts);
  });
  
  return tags;
}

// ==========================================
// 功能一：右键按需检测汉化状态 (完整核心逻辑)
// ==========================================
document.addEventListener('contextmenu', async (event) => {
  let target = event.target;
  let container = target.closest('.gl1t, tr'); 
  let glink = null;
  
  if (container) {
    glink = container.querySelector('.glink');
  } else if (target.closest('.glink')) {
    glink = target.closest('.glink');
  }

  if (!glink) return;
  if (glink.querySelector('.eh-translation-status')) return;

  let titleText = getPureTitle(glink);

  if (/chinese|汉化|翻譯|翻译|translated/i.test(titleText)) return;

  let containerText = container ? container.innerText.toLowerCase() : "";
  let imgTitle = (container && container.querySelector('img')) ? container.querySelector('img').title.toLowerCase() : "";
  let fullContext = containerText + " " + imgTitle;

  if (fullContext.includes('translated')) return;

  let isJapanese = fullContext.includes('japanese') || /[\u3040-\u309f\u30a0-\u30ff]/.test(titleText);
  if (!isJapanese) return;

  const originalTags = getTagsFromBrackets(titleText);
  
  // 提取核心标题的所有数字（如卷号 2）用于本地数字严格校验
  let rawCoreTitle = titleText.replace(/\[.*?\]|\(.*?\)|【.*?】|<.*?>/g, '').trim();
  if (!rawCoreTitle) rawCoreTitle = titleText;
  const originalNumbers = (rawCoreTitle.match(/\d+/g) || []).map(n => parseInt(n, 10));
  
  // 暴力去空格
  let noSpaceTitle = rawCoreTitle.replace(/[\s\u3000\u200B-\u200D\uFEFF\xA0]+/g, '');
  
  // 【关键调整】：language:chinese 放在最前面，完美避开单字符报错
  const query = `language:chinese ${noSpaceTitle}`;
  const searchUrl = `https://exhentai.org/?f_search=${encodeURIComponent(query)}`;

  const statusLabel = document.createElement('span');
  statusLabel.className = 'eh-translation-status';
  statusLabel.innerText = "⏳ 检索中...";
  statusLabel.style.cssText = `
    font-size: 11px;
    font-weight: bold;
    color: #e09b11;
    cursor: pointer;
    margin-right: 6px; 
    border: 1px solid #e09b11;
    padding: 2px 4px;
    border-radius: 4px;
    background-color: #2b2b2b;
    display: inline-block;
    vertical-align: middle;
  `;
  
  statusLabel.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    window.open(searchUrl, '_blank');
  };

  glink.prepend(statusLabel);

  // 【缓存读取逻辑】：如果缓存池里有这个 URL 的记录，直接读取并结束，跳过 fetch
  if (translationCache.has(searchUrl)) {
    const cachedData = translationCache.get(searchUrl);
    statusLabel.innerText = cachedData.text;
    statusLabel.style.color = cachedData.color;
    statusLabel.style.borderColor = cachedData.color;
    if (cachedData.title) statusLabel.title = cachedData.title;
    return;
  }

  try {
    const response = await fetch(searchUrl);
    const html = await response.text();

    if (html.includes('No hits found') || html.includes('No hits found</p>')) {
      statusLabel.innerText = "❌ 未汉化";
      statusLabel.style.color = "#888";
      statusLabel.style.borderColor = "#555";
      
      // 【写入缓存】：纯未汉化
      translationCache.set(searchUrl, { text: "❌ 未汉化", color: "#888", title: "" });
      
    } else {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      const resultElems = doc.querySelectorAll('.glink');
      
      let isVerified = false;

      if (originalTags.length === 0 && originalNumbers.length === 0) {
        isVerified = true;
      } else {
        for (let el of resultElems) {
          let rTitle = el.innerText;
          let rTags = getTagsFromBrackets(rTitle);
          
          // 第一关：画师/社团校验
          let hasIntersection = originalTags.length === 0 || originalTags.some(tag => rTags.includes(tag));
          
          // 第二关：卷号数字严格校验
          if (hasIntersection) {
            let rCore = rTitle.replace(/\[.*?\]|\(.*?\)|【.*?】|<.*?>/g, '').trim();
            if (!rCore) rCore = rTitle;
            let rNumbers = (rCore.match(/\d+/g) || []).map(n => parseInt(n, 10));
            
            let numberMatch = true;
            for (let num of originalNumbers) {
              if (!rNumbers.includes(num)) {
                numberMatch = false;
                break;
              }
            }
            
            if (numberMatch) {
              isVerified = true;
              break; 
            }
          }
        }
      }

      if (isVerified) {
        statusLabel.innerText = "✅ 有汉化";
        statusLabel.style.color = "#4CAF50";
        statusLabel.style.borderColor = "#4CAF50";
        
        // 【写入缓存】：验证通过
        translationCache.set(searchUrl, { text: "✅ 有汉化", color: "#4CAF50", title: "" });
        
      } else {
        statusLabel.innerText = "❌ 未汉化";
        statusLabel.style.color = "#888";
        statusLabel.style.borderColor = "#555";
        statusLabel.title = "检测到同名系列，但画师或卷号(数字)不匹配"; 
        
        // 【写入缓存】：验证失败
        translationCache.set(searchUrl, { text: "❌ 未汉化", color: "#888", title: "检测到同名系列，但画师或卷号(数字)不匹配" });
      }
    }
  } catch (err) {
    statusLabel.innerText = "⚠️ 检测失败";
  }
}, true);


// ==========================================
// 兼容保留功能：为了支持右键菜单，抓取标题和画廊链接
// ==========================================
let lastContextData = { title: "", url: "" };

document.addEventListener('contextmenu', (event) => {
  let target = event.target;
  let container = target.closest('.gl1t, tr, .gl1e'); 
  let glink = null;

  if (container) {
    glink = container.querySelector('.glink');
  } else if (target.closest('.glink')) {
    glink = target.closest('.glink');
  }

  // 1. 抓取纯净标题
  if (glink) {
    lastContextData.title = getPureTitle(glink);
  } else {
    let engTitleElem = document.getElementById('gn');
    if (engTitleElem && engTitleElem.contains(target)) {
      lastContextData.title = getPureTitle(engTitleElem);
    }
  }

  // 2. 抓取画廊链接
  let url = "";
  let aTag = target.closest('a');
  if (aTag) {
    url = aTag.href;
  } else if (container) {
    let innerA = container.querySelector('a');
    if (innerA) url = innerA.href;
  } else if (window.location.href.includes('/g/')) {
    url = window.location.href; 
  }
  lastContextData.url = url;

}, true);

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getRightClickTitle") {
    sendResponse(lastContextData);
  }
});


// ==========================================
// 功能二：在画廊详情页自动注入“查找汉化版”红色大按钮
// ==========================================
function addSearchButton() {
  const japTitleElem = document.getElementById('gj');
  const engTitleElem = document.getElementById('gn');

  if (!engTitleElem && !japTitleElem) return;

  const titleText = (japTitleElem && japTitleElem.innerText) ? japTitleElem.innerText : engTitleElem.innerText;
  let coreTitle = titleText.replace(/\[.*?\]|\(.*?\)|【.*?】|<.*?>/g, '').trim();
  if (!coreTitle) coreTitle = titleText;

  let noSpaceTitle = coreTitle.replace(/[\s\u3000\u200B-\u200D\uFEFF\xA0]+/g, '');

  const query = `language:chinese ${noSpaceTitle}`;
  const searchUrl = `https://exhentai.org/?f_search=${encodeURIComponent(query)}`;

  const btn = document.createElement('a');
  btn.href = searchUrl;
  btn.target = "_blank";
  btn.innerText = "🔍 查找汉化版";
  
  btn.style.cssText = `
    display: inline-block;
    margin-top: 10px;
    padding: 6px 12px;
    background-color: #5c0d12;
    color: #f1f1f1;
    text-decoration: none;
    border-radius: 4px;
    font-weight: bold;
    font-size: 14px;
    border: 1px solid #3a080b;
    cursor: pointer;
  `;
  btn.onmouseover = () => btn.style.backgroundColor = "#8a141b";
  btn.onmouseout = () => btn.style.backgroundColor = "#5c0d12";

  const container = document.getElementById('gd2') || engTitleElem.parentElement;
  if (container) {
    container.appendChild(btn);
  }
}

addSearchButton();