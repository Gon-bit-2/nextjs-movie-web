/**
 * Danh sách các thuộc tính rác do tiện ích mở rộng trình duyệt (Bitdefender, Grammarly, ColorZilla...)
 * tự ý chèn vào thẻ <div>, <a>, <body> trước khi React 19 thực hiện hydrate
 */
export const KNOWN_EXTENSION_ATTRIBUTES = [
  'bis_skin_checked',
  'bis_register',
  'bis_size',
  'bis_id',
  '__uv_attr_noop',
] as const;

const MAX_STRIP_PER_ELEMENT = 4;

/**
 * Quét sạch thuộc tính rác của browser extension trên cây DOM hiện tại và theo dõi MutationObserver
 * trong suốt giai đoạn nạp trang + stream <Suspense> để ngăn lỗi Hydration Mismatch trên React 19
 */
export function installExtensionAttributeCleaner(
  doc: Document = document,
  autoDisconnectDelayMs = 8000,
): () => void {
  const root = doc.documentElement;
  if (!root) return () => {};

  const attrList = [...KNOWN_EXTENSION_ATTRIBUTES];
  const selector = attrList.map((name) => `[${name}]`).join(',');
  const stripCounts = new WeakMap<Element, number>();

  /**
   * Gỡ bỏ một thuộc tính rác khỏi phần tử kèm giới hạn an toàn chống vòng lặp vô hạn
   */
  const stripSingleAttr = (el: Element, attr: string): void => {
    if (!el.hasAttribute(attr)) return;
    const nextCount = (stripCounts.get(el) ?? 0) + 1;
    if (nextCount > MAX_STRIP_PER_ELEMENT) return;
    stripCounts.set(el, nextCount);
    el.removeAttribute(attr);
  };

  /**
   * Làm sạch toàn bộ thuộc tính extension trên một nút DOM và các phần tử con của nó
   */
  const cleanSubtree = (node: ParentNode & Partial<Element>): void => {
    if (typeof node.hasAttribute === 'function') {
      for (const attr of attrList) {
        stripSingleAttr(node as Element, attr);
      }
    }
    if (typeof node.querySelectorAll === 'function') {
      const matches = node.querySelectorAll(selector);
      for (let i = 0; i < matches.length; i += 1) {
        const el = matches[i];
        for (const attr of attrList) {
          stripSingleAttr(el, attr);
        }
      }
    }
  };

  cleanSubtree(root);

  const observer = new MutationObserver((mutations) => {
    for (let i = 0; i < mutations.length; i += 1) {
      const m = mutations[i];
      if (m.type === 'attributes' && m.attributeName && m.target.nodeType === 1) {
        stripSingleAttr(m.target as Element, m.attributeName);
      } else if (m.type === 'childList') {
        for (let j = 0; j < m.addedNodes.length; j += 1) {
          const added = m.addedNodes[j];
          if (added.nodeType === 1) {
            cleanSubtree(added as Element);
          }
        }
      }
    }
  });

  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: attrList,
  });

  const handleDomReady = (): void => cleanSubtree(root);
  doc.addEventListener('DOMContentLoaded', handleDomReady, { once: true });

  let disconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleDisconnect = (): void => {
    if (disconnectTimer !== null) return;
    disconnectTimer = setTimeout(() => {
      observer.disconnect();
    }, autoDisconnectDelayMs);
  };

  const win = doc.defaultView;
  if (win) {
    if (doc.readyState === 'complete') {
      scheduleDisconnect();
    } else {
      win.addEventListener('load', scheduleDisconnect, { once: true });
    }
  }

  return () => {
    observer.disconnect();
    doc.removeEventListener('DOMContentLoaded', handleDomReady);
    if (disconnectTimer !== null) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }
  };
}

/**
 * Sinh chuỗi mã JavaScript gọn nhẹ chạy đồng bộ ngay trong thẻ <head> trước khi trình duyệt parse <body>
 * và trước khi gói bundle React 19 khởi chạy hydrateRoot
 */
export function createExtensionCleanupInlineScript(): string {
  const attrsJson = JSON.stringify(KNOWN_EXTENSION_ATTRIBUTES);
  return `(function(){try{var d=document,r=d.documentElement;if(!r||window.__phExtClean)return;window.__phExtClean=1;var a=${attrsJson},s=a.map(function(n){return"["+n+"]"}).join(","),w=typeof WeakMap==="function"?new WeakMap():null;function x(e,n){if(!e.hasAttribute(n))return;if(w){var c=(w.get(e)||0)+1;if(c>${MAX_STRIP_PER_ELEMENT})return;w.set(e,c)}e.removeAttribute(n)}function k(p){if(p.nodeType===1){for(var i=0;i<a.length;i++)x(p,a[i])}if(p.querySelectorAll){var m=p.querySelectorAll(s);for(var j=0;j<m.length;j++)for(var l=0;l<a.length;l++)x(m[j],a[l])}}k(r);var o=new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==="attributes"&&m.attributeName&&m.target.nodeType===1)x(m.target,m.attributeName);else if(m.type==="childList")for(var j=0;j<m.addedNodes.length;j++){var n=m.addedNodes[j];if(n.nodeType===1)k(n)}}});o.observe(r,{subtree:true,childList:true,attributes:true,attributeFilter:a});d.addEventListener("DOMContentLoaded",function(){k(r)},{once:true});var q=function(){setTimeout(function(){o.disconnect()},8000)};if(d.readyState==="complete")q();else window.addEventListener("load",q,{once:true})}catch(_){}})();`;
}
