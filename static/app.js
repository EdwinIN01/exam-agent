const API_BASE = 'http://127.0.0.1:8000';

/* ====== 面板导航切换 ====== */
function initNavigation() {
  const navItems = document.querySelectorAll('.nav-item');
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

/* ====== 知识库面板 ====== */
function initKnowledgePanel() {
  var uploadArea = document.querySelector('.upload-area');
  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.txt,.md,.pdf,.doc,.docx';
  fileInput.style.display = 'none';
  fileInput.addEventListener('change', function () {
    if (this.files.length > 0) uploadFile(this.files[0]);
  });
  document.body.appendChild(fileInput);
  uploadArea.addEventListener('click', function () { fileInput.click(); });
  loadDocuments();
}

function uploadFile(file) {
  var formData = new FormData();
  formData.append('file', file);
  var uploadArea = document.querySelector('.upload-area');
  uploadArea.querySelector('.placeholder-text').textContent = '上传中...';
  fetch(API_BASE + '/api/upload', { method: 'POST', body: formData })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (data.doc_id) {
        uploadArea.querySelector('.placeholder-text').textContent = '点击或拖拽文件到此处上传';
        loadDocuments();
      } else {
        uploadArea.querySelector('.placeholder-text').textContent =
          '上传失败：' + (data.detail || '未知错误');
      }
    })
    .catch(function (err) {
      uploadArea.querySelector('.placeholder-text').textContent = '上传失败：网络错误';
      console.error(err);
    });
}

function loadDocuments() {
  fetch(API_BASE + '/api/documents')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      renderDocuments(data.documents || []);
    })
    .catch(function (err) {
      console.error('获取文档列表失败：', err);
    });
}

function renderDocuments(docs) {
  var fileList = document.querySelector('.file-list');
  fileList.innerHTML = '<h3 class="section-title">已上传文档</h3>';
  if (docs.length === 0) {
    var p = document.createElement('p');
    p.className = 'placeholder-text';
    p.textContent = '暂无文档，请先上传考试资料';
    fileList.appendChild(p);
    return;
  }
  var table = document.createElement('table');
  table.className = 'doc-table';
  table.innerHTML =
    '<thead><tr><th>文件名</th><th>类型</th><th>上传时间</th><th>状态</th></tr></thead>';
  var tbody = document.createElement('tbody');
  docs.forEach(function (doc) {
    var statusText = doc.status === 'completed' ? '已完成' : doc.status;
    var statusClass = doc.status === 'completed' ? 'status-ok' : 'status-pending';
    var row = document.createElement('tr');
    row.innerHTML =
      '<td>' + escapeHtml(doc.filename) + '</td>' +
      '<td class="col-type">' + escapeHtml(doc.file_type) + '</td>' +
      '<td class="col-time">' + escapeHtml(doc.upload_time) + '</td>' +
      '<td class="col-status"><span class="' + statusClass + '">' + escapeHtml(statusText) + '</span></td>';
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  fileList.appendChild(table);
}

/* ====== 报告面板（占位，步骤11实现） ====== */
function loadReportPanel() {
  var statsDiv = document.querySelector('.report-stats');
  fetch(API_BASE + '/api/report')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      statsDiv.innerHTML =
        '<h3 class="section-title">知识库概况</h3>' +
        '<p>已上传文档总数：<strong>' + data.knowledge_base_stats.total_documents + '</strong></p>' +
        '<p>错题总数：<strong>' + data.total_wrong + '</strong></p>';
    })
    .catch(function () {
      statsDiv.innerHTML =
        '<h3 class="section-title">知识库概况</h3><p class="placeholder-text">加载失败</p>';
    });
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
});
