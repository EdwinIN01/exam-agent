var API_BASE = '';

/* ====== 面板导航切换 ====== */
function initNavigation() {
  var navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(function (item) {
    item.addEventListener('click', function () {
      var panelId = this.getAttribute('data-panel');
      switchPanel(panelId);
    });
  });
}

function switchPanel(panelId) {
  document.querySelectorAll('.nav-item').forEach(function (item) {
    item.classList.remove('active');
  });
  document.querySelectorAll('.panel').forEach(function (panel) {
    panel.classList.remove('active');
  });
  var targetNav = document.querySelector('.nav-item[data-panel="' + panelId + '"]');
  var targetPanel = document.getElementById('panel-' + panelId);
  if (targetNav) targetNav.classList.add('active');
  if (targetPanel) targetPanel.classList.add('active');
  if (panelId === 'report') loadReportPanel();
}

/* ====== 工具函数 ====== */
function escapeHtml(str) {
  var div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

/* ====== 初始化 ====== */
document.addEventListener('DOMContentLoaded', function () {
  initNavigation();
  initKnowledgePanel();
  initChatPanel();
  initQuizPanel();
  updateReviewBadge();
});

/* ====== 待复习角标 ====== */
function updateReviewBadge(optCount) {
  function setBadge(count) {
    var badge = document.querySelector('.nav-badge');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'nav-badge';
        var reportNav = document.querySelector('.nav-item[data-panel="report"]');
        if (reportNav) reportNav.appendChild(badge);
      }
      badge.textContent = count > 99 ? '99+' : count;
      badge.style.display = '';
    } else if (badge) {
      badge.style.display = 'none';
    }
  }

  if (optCount !== undefined) {
    setBadge(optCount);
  } else {
    fetch(API_BASE + '/api/report')
      .then(function (res) { return res.json(); })
      .then(function (data) { setBadge(data.due_count || 0); })
      .catch(function () {});
  }
}
