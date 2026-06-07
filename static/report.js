/* ====== 报告面板 ====== */
function loadReportPanel() {
  var statsDiv = document.querySelector('.report-stats');
  var wrongDiv = document.querySelector('.report-wrong');
  statsDiv.innerHTML = '<h3 class="section-title">知识库概况</h3><p class="placeholder-text">加载中...</p>';
  wrongDiv.innerHTML = '<h3 class="section-title">错题记录与薄弱点分析</h3><p class="placeholder-text">加载中...</p>';

  fetch(API_BASE + '/api/report')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      renderReportStats(statsDiv, data);
      renderReportWrong(wrongDiv, data);
    })
    .catch(function () {
      statsDiv.innerHTML =
        '<h3 class="section-title">知识库概况</h3><p class="placeholder-text">加载失败，请检查后端服务是否启动</p>';
      wrongDiv.innerHTML =
        '<h3 class="section-title">错题记录与薄弱点分析</h3><p class="placeholder-text">加载失败</p>';
    });
}

function renderReportStats(container, data) {
  var totalDocs = data.knowledge_base_stats.total_documents;
  var totalWrong = data.total_wrong;
  var reviewed = data.reviewed_count;
  var unreviewed = data.unreviewed_count;
  container.innerHTML =
    '<h3 class="section-title">知识库概况</h3>' +
    '<div class="stats-grid">' +
    '<div class="stat-card"><span class="stat-number">' + totalDocs + '</span><span class="stat-label">已上传文档</span></div>' +
    '<div class="stat-card"><span class="stat-number">' + totalWrong + '</span><span class="stat-label">错题总数</span></div>' +
    '<div class="stat-card stat-reviewed"><span class="stat-number">' + reviewed + '</span><span class="stat-label">已复习</span></div>' +
    '<div class="stat-card stat-unreviewed"><span class="stat-number">' + unreviewed + '</span><span class="stat-label">待复习</span></div>' +
    '</div>';
}

function renderReportWrong(container, data) {
  var wrongQuestions = data.wrong_questions || [];
  var weakAreas = data.weak_areas || {};
  var html = '<h3 class="section-title">薄弱点分析</h3>';

  var areaKeys = Object.keys(weakAreas);
  if (areaKeys.length > 0) {
    html += '<div class="weak-area-list">';
    areaKeys.forEach(function (reason) {
      html += '<span class="weak-tag">' + escapeHtml(reason) + '（' + weakAreas[reason] + '题）</span>';
    });
    html += '</div>';
  } else {
    html += '<p class="placeholder-text">暂无薄弱点数据，多做测验后会逐步分析</p>';
  }

  html += '<h3 class="section-title">错题记录</h3>';
  if (wrongQuestions.length === 0) {
    html += '<p class="placeholder-text">暂无错题记录，继续加油！</p>';
  } else {
    html += '<div class="wrong-list">';
    wrongQuestions.forEach(function (wq) {
      var reason = wq.mistake_reason || '未分类';
      var reviewCount = wq.review_count || 0;
      var createdAt = wq.created_at || '';
      html +=
        '<div class="wrong-item" data-id="' + wq.id + '">' +
        '<div class="wrong-question">' + escapeHtml(wq.question) + '</div>' +
        '<div class="wrong-detail">' +
        '<div class="wrong-label">📝 你的作答</div>' +
        '<div class="wrong-user-answer">' + escapeHtml(wq.user_answer || '（未作答）') + '</div>' +
        '<div class="wrong-label">✅ 标准答案</div>' +
        '<div class="wrong-standard-answer">' + escapeHtml(wq.standard_answer) + '</div>' +
        '</div>' +
        '<div class="wrong-meta">' +
        '<span>错误原因：' + escapeHtml(reason) + '</span>' +
        '<span>复习 ' + reviewCount + ' 次</span>' +
        '<span>' + escapeHtml(createdAt) + '</span>' +
        '<button class="btn btn-sm btn-outline btn-review">标记已复习</button>' +
        '<button class="btn btn-sm btn-delete btn-delete-wrong">删除</button>' +
        '</div>' +
        '</div>';
    });
    html += '</div>';
  }
  container.innerHTML = html;

  var reviewBtns = container.querySelectorAll('.btn-review');
  reviewBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var wrongId = this.closest('.wrong-item').getAttribute('data-id');
      markWrongReviewed(wrongId, this);
    });
  });

  var deleteBtns = container.querySelectorAll('.btn-delete-wrong');
  deleteBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var wrongId = this.closest('.wrong-item').getAttribute('data-id');
      deleteWrongQuestion(wrongId);
    });
  });
}

function markWrongReviewed(wrongId, btn) {
  btn.disabled = true;
  btn.textContent = '提交中...';
  fetch(API_BASE + '/api/review/' + wrongId, { method: 'POST' })
    .then(function (res) {
      if (!res.ok) throw new Error('请求失败');
      return res.json();
    })
    .then(function () {
      loadReportPanel();
    })
    .catch(function () {
      btn.disabled = false;
      btn.textContent = '标记已复习';
      alert('操作失败，请重试');
    });
}

function deleteWrongQuestion(wrongId) {
  if (!confirm('确定删除这条错题记录吗？')) return;
  fetch(API_BASE + '/api/wrong_answer/' + wrongId, { method: 'DELETE' })
    .then(function (res) {
      if (!res.ok) throw new Error('删除失败');
      return res.json();
    })
    .then(function () {
      loadReportPanel();
    })
    .catch(function () {
      alert('删除失败，请重试');
    });
}
