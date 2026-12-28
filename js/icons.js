(function () {
  var sprite = `
<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.7-3.7"/></symbol>
  <symbol id="i-sliders" viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></symbol>
  <symbol id="i-folder" viewBox="0 0 24 24"><path d="M3 7.2A2.2 2.2 0 0 1 5.2 5h3.9l2 2.4h7.7A2.2 2.2 0 0 1 21 9.6v7.2A2.2 2.2 0 0 1 18.8 19H5.2A2.2 2.2 0 0 1 3 16.8z"/><path d="M3 10.5h18" opacity=".45"/></symbol>
  <symbol id="i-bookopen" viewBox="0 0 24 24"><path d="M12 6.6C10.1 4.9 7.6 4.3 4 4.5v13.2c3.6-.2 6.1.4 8 2.1 1.9-1.7 4.4-2.3 8-2.1V4.5c-3.6-.2-6.1.4-8 2.1z"/><path d="M12 6.6v13.2"/></symbol>
  <symbol id="i-feather" viewBox="0 0 24 24"><path d="M20.2 12.2a6 6 0 0 0-8.5-8.5L5 10.5V19h8.5z"/><path d="M16 8 2.5 21.5"/><path d="M17.5 15H9"/></symbol>
  <symbol id="i-note" viewBox="0 0 24 24"><path d="M13.5 3.5H6.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V9.5z"/><path d="M13.5 3.5v6h6"/><path d="M8 13.5h8M8 17h5"/></symbol>
  <symbol id="i-chevL" viewBox="0 0 24 24"><path d="M14.5 5.5 8 12l6.5 6.5"/></symbol>
  <symbol id="i-chevR" viewBox="0 0 24 24"><path d="M9.5 5.5 16 12l-6.5 6.5"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></symbol>
  <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3.1l2.75 5.7 6.25.9-4.55 4.45 1.1 6.25L12 17.45 6.45 20.4l1.1-6.25L3 9.7l6.25-.9z"/></symbol>
  <symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M3.6 12h16.8"/><path d="M12 3.4c2.4 2.5 3.7 5.4 3.7 8.6s-1.3 6.1-3.7 8.6c-2.4-2.5-3.7-5.4-3.7-8.6s1.3-6.1 3.7-8.6z"/></symbol>
  <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9.2 7V4.6h5.6V7"/><path d="M6.4 7l.8 12.3A1.6 1.6 0 0 0 8.8 20.8h6.4a1.6 1.6 0 0 0 1.6-1.5L17.6 7"/><path d="M10.2 11v6M13.8 11v6"/></symbol>
  <symbol id="i-bookmark" viewBox="0 0 24 24"><path d="M6.5 3.8h11v16.7L12 16.4l-5.5 4.1z"/></symbol>
  <symbol id="i-more" viewBox="0 0 24 24"><circle cx="5.2" cy="12" r="1.55" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.55" fill="currentColor" stroke="none"/><circle cx="18.8" cy="12" r="1.55" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5.5v13M5.5 12h13"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="M4.8 12.6l4.8 4.8L19.2 6.8"/></symbol>
  <symbol id="i-indent" viewBox="0 0 24 24"><path d="M3.5 8 7.5 12l-4 4"/><path d="M11 6.5h9.5M11 12h9.5M11 17.5h9.5"/><path d="M3.5 3.5h17" opacity="0"/></symbol>
  <symbol id="i-list" viewBox="0 0 24 24"><circle cx="5" cy="7" r="1.5" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="1.5" fill="currentColor" stroke="none"/><path d="M9.5 7h10.5M9.5 12h10.5M9.5 17h10.5"/></symbol>
  <symbol id="i-checkbox" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3.2"/><path d="M8 12.3l2.9 2.9 5.2-5.8"/></symbol>
  <symbol id="i-radio" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-tab" viewBox="0 0 24 24"><path d="M4 12h11.5"/><path d="M11.5 7.5 16 12l-4.5 4.5"/><path d="M20 5.5v13"/></symbol>
  <symbol id="i-moon" viewBox="0 0 24 24"><path d="M20 14.6A8.6 8.6 0 1 1 9.4 4a7 7 0 0 0 10.6 10.6z"/></symbol>
  <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6"/></symbol>
  <symbol id="i-auto" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M12 3.4a8.6 8.6 0 0 1 0 17.2z" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-turn" viewBox="0 0 24 24"><path d="M6.5 3.5h8l4 4v13h-12z"/><path d="M14.5 3.5v4h4"/><path d="M6.5 20.5c5.2 0 8.5-2.8 10.2-7.6"/><path d="M13.5 14.6l3.4-2 1.7 3.5"/></symbol>
  <symbol id="i-swipe" viewBox="0 0 24 24"><path d="M3.5 12h15"/><path d="M13.8 7.2 18.6 12l-4.8 4.8"/><path d="M7.2 5.5h3.4M7.2 18.5h3.4" opacity=".55"/></symbol>
  <symbol id="i-fade" viewBox="0 0 24 24"><circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6" opacity=".45"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-signal" viewBox="0 0 24 24"><rect x="3" y="15.5" width="3.2" height="4.5" rx="1" fill="currentColor" stroke="none"/><rect x="8" y="12.8" width="3.2" height="7.2" rx="1" fill="currentColor" stroke="none"/><rect x="13" y="9.8" width="3.2" height="10.2" rx="1" fill="currentColor" stroke="none"/><rect x="18" y="6.5" width="3.2" height="13.5" rx="1" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-wifi" viewBox="0 0 24 24"><path d="M3.8 10.2a11.6 11.6 0 0 1 16.4 0"/><path d="M7 13.6a7 7 0 0 1 10 0"/><circle cx="12" cy="17.4" r="1.5" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-battery" viewBox="0 0 24 24"><rect x="2" y="7.6" width="17.5" height="8.8" rx="2.6"/><path d="M22 10.6v2.8" stroke-width="2.4"/><rect x="4.2" y="9.8" width="12.6" height="4.4" rx="1.1" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4l10.2-10.2a2.4 2.4 0 0 0-3.4-3.4L4.6 16.6z"/><path d="M13.8 7.4l3.4 3.4"/></symbol>
  <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3.2 2"/></symbol>
  <symbol id="i-arrowUR" viewBox="0 0 24 24"><path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/></symbol>
  <symbol id="i-drive" viewBox="0 0 24 24"><path d="M9.2 4.5h5.6l5.2 9-2.8 4.9H6.8L4 13.5z"/><path d="M9.2 4.5 6.8 18.4"/><path d="M15.4 4.5 18.2 13.5H6.8"/></symbol>
  <symbol id="i-cloud" viewBox="0 0 24 24"><path d="M7.6 18.5h9.6a3.7 3.7 0 0 0 .5-7.4A5.4 5.4 0 0 0 7.2 9.6a4.4 4.4 0 0 0 .4 8.9z"/></symbol>
  <symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20.4S3.8 15.6 3.8 9.5A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.2 2.7c0 6.1-8.2 10.9-8.2 10.9z"/></symbol>
  <symbol id="i-lang" viewBox="0 0 24 24"><path d="M3.5 6.2h9.2M8.1 4v2.2M10.6 6.2c-.7 3.6-2.8 6.6-6.1 8.6M6.3 8.7c1 2.1 2.6 3.9 4.8 5"/><path d="M12.5 20l3.7-9.4L19.9 20"/><path d="M13.8 16.9h4.8"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="8.6" y="8.6" width="11" height="11" rx="2"/><path d="M15.4 8.6V6.4a2 2 0 0 0-2-2H6.4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2.2"/></symbol>
  <symbol id="i-marker" viewBox="0 0 24 24"><path d="M15.2 4.2l4.6 4.6-8.6 8.6H6.6v-4.6z"/><path d="M4.2 20h15.6" opacity=".55"/></symbol>
  <symbol id="i-key" viewBox="0 0 24 24"><circle cx="8" cy="15.6" r="4.1"/><path d="M11 12.7l8.8-8.8"/><path d="M16.6 7.1l2.6 2.6M13.8 9.9l2 2"/></symbol>
  <symbol id="i-play" viewBox="0 0 24 24"><path d="M7.5 5.2v13.6L19 12z"/></symbol>
  <symbol id="i-pause" viewBox="0 0 24 24"><path d="M8.4 5.4v13.2M15.6 5.4v13.2"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M19.6 12a7.6 7.6 0 1 1-2.3-5.4"/><path d="M19.8 4.6v4.2h-4.2"/></symbol>
  <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v11"/><path d="M7.6 10.8 12 15.2l4.4-4.4"/><path d="M5 19.6h14"/></symbol>
  <symbol id="i-grid" viewBox="0 0 24 24"><rect x="4" y="4" width="6.6" height="6.6" rx="1.4"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="1.4"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="1.4"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="1.4"/></symbol>
  <symbol id="i-tag" viewBox="0 0 24 24"><path d="M4 5.2v6.3l8.5 8.5 6.3-6.3-8.5-8.5z"/><circle cx="8.2" cy="8.8" r="1.3" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-catalog" viewBox="0 0 24 24"><path d="M4.5 5.2h5.3a2.4 2.4 0 0 1 2.2 2.4v12a2 2 0 0 0-2-1.9H4.5z"/><path d="M19.5 5.2h-5.3a2.4 2.4 0 0 0-2.2 2.4v12a2 2 0 0 1 2-1.9h5.5z"/></symbol>
</svg>`;
  document.addEventListener('DOMContentLoaded', function () {
    document.body.insertAdjacentHTML('afterbegin', sprite);
  });
  if (document.readyState !== 'loading') {
    document.body.insertAdjacentHTML('afterbegin', sprite);
  }
})();
