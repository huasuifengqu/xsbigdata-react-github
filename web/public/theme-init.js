// 主题防闪(FOUC):CSS 应用前从 cookie/localStorage 恢复暗黑标记,避免刷新白屏闪烁。
// 必须在 <head> 中同步(无 defer/async)加载;键与 theme store 一致(xs-theme)。
;(function () {
  try {
    var m = document.cookie.match(/(?:^|; )xs-theme=([^;]*)/)
    var d = m ? m[1] : ''
    if (!d) {
      try {
        d = localStorage.getItem('xs-theme') || ''
      } catch {}
    }
    if (d === '1') {
      document.documentElement.setAttribute('data-theme', 'dark')
      document.documentElement.style.colorScheme = 'dark'
      document.documentElement.style.backgroundColor = '#141a16'
    }
  } catch {}
})()
