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
        uploadArea.querySelector('.placeholder-text').textContent = '文件已接收，后台处理中...';
        loadDocuments();
        pollUntilReady();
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

function pollUntilReady() {
  fetch(API_BASE + '/api/documents')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var docs = data.documents || [];
      var hasProcessing = docs.some(function (d) { return d.status === 'processing'; });
      if (hasProcessing) {
        setTimeout(pollUntilReady, 2000);
      } else {
        document.querySelector('.upload-area .placeholder-text').textContent =
          '点击或拖拽文件到此处上传';
      }
      renderDocuments(docs);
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
    '<thead><tr><th>文件名</th><th>类型</th><th>上传时间</th><th>状态</th><th>操作</th></tr></thead>';
  var tbody = document.createElement('tbody');
  docs.forEach(function (doc) {
    var statusText = doc.status === 'completed' ? '已完成' : (doc.status === 'failed' ? '失败' : '处理中');
    var statusClass = doc.status === 'completed' ? 'status-ok' : (doc.status === 'failed' ? 'status-fail' : 'status-pending');
    var row = document.createElement('tr');
    row.innerHTML =
      '<td>' + escapeHtml(doc.filename) + '</td>' +
      '<td class="col-type">' + escapeHtml(doc.file_type) + '</td>' +
      '<td class="col-time">' + escapeHtml(doc.upload_time) + '</td>' +
      '<td class="col-status"><span class="' + statusClass + '">' + escapeHtml(statusText) + '</span></td>' +
      '<td class="col-action"><button class="btn btn-sm btn-outline btn-delete" data-id="' + doc.id + '">删除</button></td>';
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  fileList.appendChild(table);
  table.addEventListener('click', function (e) {
    var btn = e.target.closest('.btn-delete');
    if (!btn) return;
    var docId = btn.getAttribute('data-id');
    if (confirm('确定删除该文档吗？这将同时清除相关的向量数据。')) {
      deleteDocument(docId);
    }
  });
}

function deleteDocument(docId) {
  fetch(API_BASE + '/api/document/' + docId, { method: 'DELETE' })
    .then(function (res) {
      if (!res.ok) throw new Error('删除失败');
      return res.json();
    })
    .then(function () {
      loadDocuments();
    })
    .catch(function (err) {
      alert('删除失败：' + err.message);
    });
}
