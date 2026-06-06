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

/* ====== 智能问答面板 ====== */
function initChatPanel() {
  var inputArea = document.querySelector('.chat-input-area');
  inputArea.innerHTML =
    '<div class="chat-input-row">' +
    '<input type="text" class="chat-input" placeholder="输入你的问题，基于知识库作答...">' +
    '<button class="btn btn-primary" id="btn-send">发送</button>' +
    '</div>';
  document.getElementById('btn-send').addEventListener('click', sendMessage);
  var input = inputArea.querySelector('.chat-input');
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') sendMessage();
  });
  chatMessages = [];
}

var chatMessages = [];

function sendMessage() {
  var input = document.querySelector('.chat-input');
  var question = input.value.trim();
  if (!question) return;
  input.value = '';
  addChatBubble('user', question);
  fetch(API_BASE + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: question })
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      addChatBubble('assistant', data.answer || '（未获取到回答）');
    })
    .catch(function () {
      addChatBubble('assistant', '请求失败，请检查后端服务是否启动。');
    });
}

function addChatBubble(role, text) {
  var chatArea = document.querySelector('.chat-area');
  if (chatMessages.length === 0) chatArea.innerHTML = '';
  var wrapper = document.createElement('div');
  wrapper.className = 'chat-message ' + role;
  var label = role === 'user' ? '你' : 'AI 助教';
  var formattedText = escapeHtml(text).replace(/\n/g, '<br>');
  wrapper.innerHTML =
    '<div class="chat-label">' + label + '</div>' +
    '<div class="chat-bubble ' + role + '">' + formattedText + '</div>';
  chatArea.appendChild(wrapper);
  chatArea.scrollTop = chatArea.scrollHeight;
  chatMessages.push({ role: role, text: text });
}

/* ====== 工具：解析 LLM 输出段落 ====== */
function parseSection(text, marker) {
  var startTag = '【' + marker + '】';
  var startIdx = text.indexOf(startTag);
  if (startIdx === -1) return text;
  var content = text.substring(startIdx);
  var endIdx = content.indexOf('【', 3);
  if (endIdx > 0) content = content.substring(0, endIdx);
  return content.trim();
}

/* ====== 背诵与测验面板 ====== */
var quizData = { questions: [], results: [], currentIndex: 0 };

function initQuizPanel() {
  document.querySelectorAll('.toggle-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchMode(this.getAttribute('data-mode'));
    });
  });
  initOutlineMode();
  initQuizMode();
}

function switchMode(mode) {
  document.querySelectorAll('.toggle-btn').forEach(function (b) { b.classList.remove('active'); });
  document.querySelector('.toggle-btn[data-mode="' + mode + '"]').classList.add('active');
  document.querySelectorAll('.mode-panel').forEach(function (p) { p.classList.remove('active'); });
  document.getElementById('mode-' + mode).classList.add('active');
}

function initOutlineMode() {
  var actions = document.querySelector('#mode-outline .mode-actions');
  actions.innerHTML = '<button class="btn btn-primary" id="btn-gen-outline">生成提纲</button>';
  document.getElementById('btn-gen-outline').addEventListener('click', generateOutline);
}

function generateOutline() {
  var content = document.querySelector('#mode-outline .outline-content');
  content.innerHTML = '<p class="placeholder-text">正在生成背诵提纲...</p>';
  fetch(API_BASE + '/api/quiz', { method: 'POST' })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var outline = parseSection(data.quiz_content || '', '背诵提纲');
      content.innerHTML =
        '<pre class="quiz-text" style="max-height:400px">' + escapeHtml(outline) + '</pre>';
    })
    .catch(function () {
      content.innerHTML = '<p class="placeholder-text">生成失败，请检查后端服务是否启动。</p>';
    });
}

/* ====== 测验：解析题目 ====== */
function parseQuestions(text) {
  if (!text || !text.trim()) return [{ question: '题目生成失败，请重试', full: '' }];
  var cleanText = text.trim();
  var parts = splitByQuestions(cleanText);
  if (parts.length === 0) {
    return [{ question: cleanText, full: cleanText }];
  }
  return parts.map(function (p) {
    var trimmed = p.trim();
    if (!trimmed || trimmed.length < 5) return null;
    return { question: trimmed, full: trimmed };
  }).filter(function (q) { return q; });
}

function splitByQuestions(text) {
  var patterns = [
    /\n(?=\d+[\.\、\)]\s)/,
    /(?=第\d+题[:：\s])/,
    /\n(?=题目\d+[:：\s])/
  ];
  for (var i = 0; i < patterns.length; i++) {
    var parts = text.split(patterns[i]);
    var valid = parts.filter(function (p) { return p.trim().length > 10; });
    if (valid.length >= 1) return valid;
  }
  return [text];
}

function initQuizMode() {
  var actions = document.querySelector('#mode-quiz .mode-actions');
  actions.innerHTML = '<button class="btn btn-primary" id="btn-gen-quiz">生成测验</button>';
  document.getElementById('btn-gen-quiz').addEventListener('click', generateAndShowQuiz);
}

function generateAndShowQuiz() {
  var content = document.querySelector('#mode-quiz .quiz-content');
  content.innerHTML = '<p class="placeholder-text">AI 正在出题...</p>';
  var prompt =
    '你是一位考试出题老师。请基于你的知识库出3道模拟测验题。\n\n' +
    '严格要求：只出题目，绝对不要给出答案和解析。\n' +
    '题目格式要求：每道题以"1. "、"2. "、"3. "开头，换行分隔。\n' +
    '题型可以是选择题或简答题。\n\n' +
    '现在请出题（只出题目）：';
  fetch(API_BASE + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: prompt })
  })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      var rawText = data.answer || '';
      if (!rawText.trim()) {
        content.innerHTML = '<p class="placeholder-text">出题失败，请确认知识库中有资料后再试</p>';
        return;
      }
      quizData.questions = parseQuestions(rawText);
      quizData.results = [];
      quizData.currentIndex = 0;
      buildQuizUI();
    })
    .catch(function (err) {
      content.innerHTML = '<p class="placeholder-text">生成失败：' + (err.message || '请检查后端服务') + '</p>';
    });
}

function buildQuizUI() {
  var content = document.querySelector('#mode-quiz .quiz-content');
  var total = quizData.questions.length;
  if (total === 0) {
    content.innerHTML = '<p class="placeholder-text">解析题目失败，请点击生成按钮重试</p>';
    return;
  }
  content.innerHTML =
    '<div class="quiz-step" id="quiz-step">' +
    '<p class="quiz-start-hint">已准备 <strong>' + total + '</strong> 道题，点击下方按钮开始逐题作答</p>' +
    '<button class="btn btn-primary" id="btn-start-quiz">开始逐题作答</button>' +
    '</div>';
  document.getElementById('btn-start-quiz').addEventListener('click', startQuiz);
}

function startQuiz() {
  quizData.currentIndex = 0;
  quizData.results = [];
  showCurrentQuestion();
}

function showCurrentQuestion() {
  var step = document.getElementById('quiz-step');
  var idx = quizData.currentIndex;
  var total = quizData.questions.length;
  var qNum = idx + 1;
  var question = quizData.questions[idx];
  var prevAnswer = quizData.results[idx] || {};
  step.innerHTML =
    '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + total + ' 题</div>' +
    '<div class="step-card">' +
    '<div class="step-question">' + escapeHtml(question.question) + '</div>' +
    '<textarea class="form-textarea step-answer" rows="4" placeholder="在此输入你的答案...">' +
    escapeHtml(prevAnswer.userAnswer || '') +
    '</textarea>' +
    '<div class="step-actions">' +
    '<button class="btn btn-primary" id="btn-submit-answer">提交答案</button>' +
    '</div>' +
    '</div>';
  document.getElementById('btn-submit-answer').addEventListener('click', submitAnswer);
}

function submitAnswer() {
  var userAnswer = document.querySelector('.step-answer').value.trim();
  if (!userAnswer) return;
  var step = document.getElementById('quiz-step');
  var idx = quizData.currentIndex;
  var qNum = idx + 1;
  var question = quizData.questions[idx];
  step.innerHTML =
    '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + quizData.questions.length + ' 题</div>' +
    '<div class="step-card step-check">' +
    '<div class="step-question">' + escapeHtml(question.question) + '</div>' +
    '<div class="step-label">📝 你的作答</div>' +
    '<div class="step-user-answer">' + escapeHtml(userAnswer) + '</div>' +
    '<div class="step-label">🤖 AI 批改中...</div>' +
    '<div class="step-ai-loading">AI 正在评阅你的答案，请稍候...</div>' +
    '</div>';
  var gradingPrompt =
    '你是一位严格的考试批改老师。请批改以下学生的作答。\n\n' +
    '【题目与标准答案】\n' + question.full + '\n\n' +
    '【学生作答】\n' + userAnswer + '\n\n' +
    '请严格判断对错，并按以下格式回复：\n' +
    '判断：正确 或 错误\n' +
    '正确答案：（给出标准答案）\n' +
    '解析：（简要说明理由，指出学生答案的对错之处）';
  fetch(API_BASE + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: gradingPrompt })
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var aiResult = data.answer || '批改失败，请重试';
      var isCorrect = aiResult.indexOf('判断：正确') > -1;
      var isWrong = aiResult.indexOf('判断：错误') > -1;
      showGradingResult(idx, qNum, userAnswer, aiResult, isCorrect, isWrong);
    })
    .catch(function () {
      step.innerHTML =
        '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + quizData.questions.length + ' 题</div>' +
        '<div class="step-card step-check">' +
        '<p class="placeholder-text">AI 批改请求失败，请检查后端服务后重试</p>' +
        '<button class="btn btn-outline" id="btn-retry-grade">重新批改</button>' +
        '</div>';
      document.getElementById('btn-retry-grade').addEventListener('click', function () {
        submitAnswer();
      });
    });
}

function showGradingResult(idx, qNum, userAnswer, aiResult, isCorrect, isWrong) {
  var step = document.getElementById('quiz-step');
  var question = quizData.questions[idx];
  var resultClass = isCorrect ? 'grade-correct' : (isWrong ? 'grade-wrong' : 'grade-unknown');
  var resultText = isCorrect ? '✓ AI 判断：回答正确' : (isWrong ? '✗ AI 判断：回答错误' : 'AI 判断结果未知');
  step.innerHTML =
    '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + quizData.questions.length + ' 题</div>' +
    '<div class="step-card step-check">' +
    '<div class="step-question">' + escapeHtml(question.question) + '</div>' +
    '<div class="step-label">📝 你的作答</div>' +
    '<div class="step-user-answer">' + escapeHtml(userAnswer) + '</div>' +
    '<div class="grading-result ' + resultClass + '">' + resultText + '</div>' +
    '<div class="step-correct-answer">' + escapeHtml(aiResult) + '</div>' +
    '<div class="step-actions">' +
    '<button class="btn btn-primary" id="btn-next-question">下一题 →</button>' +
    '</div>' +
    '</div>';
  markResult(!isCorrect, userAnswer);
  document.getElementById('btn-next-question').addEventListener('click', function () {
    if (quizData.currentIndex >= quizData.questions.length) {
      showQuizSummary();
    } else {
      showCurrentQuestion();
    }
  });
}

function markResult(isWrong, userAnswer) {
  var question = quizData.questions[quizData.currentIndex];
  quizData.results[quizData.currentIndex] = {
    userAnswer: userAnswer,
    isWrong: isWrong
  };
  if (isWrong) {
    saveWrongToDb('第 ' + (quizData.currentIndex + 1) + ' 题', question.full, userAnswer);
  }
  quizData.currentIndex++;
}

function saveWrongToDb(question, correctAnswer, userAnswer) {
  fetch(API_BASE + '/api/wrong_answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: question,
      standard_answer: correctAnswer,
      user_answer: userAnswer,
      mistake_reason: ''
    })
  }).catch(function () {});
}

function showQuizSummary() {
  var step = document.getElementById('quiz-step');
  var right = 0, wrong = 0;
  quizData.results.forEach(function (r) { r.isWrong ? wrong++ : right++; });
  var cardsHtml = '';
  quizData.results.forEach(function (r, i) {
    var icon = r.isWrong ? '✗' : '✓';
    var cls = r.isWrong ? 'summary-wrong' : 'summary-right';
    cardsHtml +=
      '<div class="summary-card ' + cls + '">' +
      '<span class="summary-icon">' + icon + '</span>' +
      '<span class="summary-label">第 ' + (i + 1) + ' 题</span>' +
      '</div>';
  });
  step.innerHTML =
    '<div class="quiz-summary">' +
    '<h3 class="section-title">📊 测验结果</h3>' +
    '<div class="summary-score">答对 <strong>' + right + '</strong> 题，答错 <strong>' + wrong + '</strong> 题</div>' +
    '<div class="summary-cards">' + cardsHtml + '</div>' +
    '<div class="step-actions" style="margin-top:14px">' +
    '<button class="btn btn-primary" id="btn-retry">再来一次</button>' +
    '<button class="btn btn-outline" id="btn-new-quiz">生成新测验</button>' +
    '</div>' +
    '</div>';
  document.getElementById('btn-retry').addEventListener('click', startQuiz);
  document.getElementById('btn-new-quiz').addEventListener('click', generateAndShowQuiz);
}

/* ====== 报告面板 ====== */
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
  initChatPanel();
  initQuizPanel();
});
