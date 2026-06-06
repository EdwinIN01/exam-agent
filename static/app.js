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

/* ====== 测验：解析题目与答案 ====== */
function parseQuizResponse(rawText) {
  if (!rawText || !rawText.trim()) {
    return [{ id: 1, stem: '题目生成失败，请重试', fullText: '', type: 'open', options: [], standardAnswer: '' }];
  }
  var text = rawText.trim();

  var qMarkers = [];
  var qRegex = /【题目(\d+)】/g;
  var m;
  while ((m = qRegex.exec(text)) !== null) {
    qMarkers.push({ index: m.index, number: parseInt(m[1]), len: m[0].length });
  }

  var aMarkers = [];
  var aRegex = /【答案(\d+)】/g;
  while ((m = aRegex.exec(text)) !== null) {
    aMarkers.push({ index: m.index, number: parseInt(m[1]), len: m[0].length });
  }

  if (qMarkers.length === 0) {
    return [{ id: 1, stem: text, fullText: text, type: 'open', options: [], standardAnswer: '' }];
  }

  var questions = [];
  for (var i = 0; i < qMarkers.length; i++) {
    var qm = qMarkers[i];
    var am = null;
    for (var j = 0; j < aMarkers.length; j++) {
      if (aMarkers[j].number === qm.number) { am = aMarkers[j]; break; }
    }

    var qStart = qm.index + qm.len;
    var qEnd = text.length;
    if (am && am.index > qStart) { qEnd = am.index; }

    var qText = text.substring(qStart, qEnd).trim();

    var aText = '';
    if (am) {
      var aStart = am.index + am.len;
      var aEnd = text.length;
      for (var k = 0; k < qMarkers.length; k++) {
        if (qMarkers[k].index > am.index) { aEnd = Math.min(aEnd, qMarkers[k].index); }
      }
      for (var k2 = 0; k2 < aMarkers.length; k2++) {
        if (aMarkers[k2].index > am.index && aMarkers[k2].index < aEnd) {
          aEnd = aMarkers[k2].index;
        }
      }
      aText = text.substring(aStart, aEnd).trim();
    }

    var typeInfo = detectQuestionType(qText);
    questions.push({
      id: qm.number,
      stem: typeInfo.stem,
      fullText: qText,
      type: typeInfo.type,
      options: typeInfo.options,
      standardAnswer: aText
    });
  }

  return questions.length > 0 ? questions
    : [{ id: 1, stem: text, fullText: text, type: 'open', options: [], standardAnswer: '' }];
}

function detectQuestionType(qText) {
  var lines = qText.split('\n');
  var optionLines = [];
  var stemLines = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (/^[A-D][\.\、\)）]/.test(line)) {
      optionLines.push(line);
    } else if (line) {
      stemLines.push(line);
    }
  }

  if (optionLines.length >= 2) {
    var options = [];
    for (var i = 0; i < optionLines.length; i++) {
      var match = optionLines[i].match(/^([A-D])[\.\、\)）]\s*(.+)/);
      if (match) {
        options.push({ label: match[1], text: match[2] });
      }
    }
    return { type: 'mc', stem: stemLines.join('\n'), options: options };
  }

  return { type: 'open', stem: qText, options: [] };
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
    '严格按以下格式输出（仅输出题目和答案，不要加任何额外说明）：\n\n' +
    '【题目1】\n' +
    '题型：选择题 或 简答题\n' +
    '（题目内容。如为选择题，必须包含四个选项：）\n' +
    'A. 选项内容\n' +
    'B. 选项内容\n' +
    'C. 选项内容\n' +
    'D. 选项内容\n\n' +
    '【答案1】\n' +
    '正确答案：（正确选项或答案要点）\n' +
    '解析：（简要解析）\n\n' +
    '【题目2】\n' +
    '...\n\n' +
    '【答案2】\n' +
    '...\n\n' +
    '现在请出题：';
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
      quizData.questions = parseQuizResponse(rawText);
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
  var prevResult = quizData.results[idx] || {};

  var answerAreaHtml = '';
  if (question.type === 'mc') {
    var optionsHtml = '';
    var prevSel = prevResult.userAnswer || '';
    for (var oi = 0; oi < question.options.length; oi++) {
      var opt = question.options[oi];
      var selClass = (prevSel === opt.label) ? ' selected' : '';
      optionsHtml +=
        '<div class="option-item' + selClass + '" data-option="' + opt.label + '">' +
        '<span class="option-radio">' + opt.label + '</span>' +
        '<span class="option-text">' + escapeHtml(opt.text) + '</span>' +
        '</div>';
    }
    answerAreaHtml = '<div class="option-list">' + optionsHtml + '</div>';
  } else {
    answerAreaHtml =
      '<textarea class="form-textarea step-answer" rows="4" placeholder="在此输入你的答案...">' +
      escapeHtml(prevResult.userAnswer || '') +
      '</textarea>';
  }

  step.innerHTML =
    '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + total + ' 题</div>' +
    '<div class="step-card">' +
    '<div class="step-question">' + escapeHtml(question.stem) + '</div>' +
    answerAreaHtml +
    '<div class="step-actions">' +
    '<button class="btn btn-primary" id="btn-submit-answer">提交答案</button>' +
    '</div>' +
    '</div>';

  if (question.type === 'mc') {
    var optionItems = step.querySelectorAll('.option-item');
    optionItems.forEach(function (item) {
      item.addEventListener('click', function () {
        optionItems.forEach(function (oi) { oi.classList.remove('selected'); });
        this.classList.add('selected');
      });
    });
  }

  document.getElementById('btn-submit-answer').addEventListener('click', submitAnswer);
}

function submitAnswer() {
  var step = document.getElementById('quiz-step');
  var idx = quizData.currentIndex;
  var qNum = idx + 1;
  var question = quizData.questions[idx];

  var userAnswer;
  if (question.type === 'mc') {
    var selItem = step.querySelector('.option-item.selected');
    if (!selItem) return;
    userAnswer = selItem.getAttribute('data-option');
  } else {
    userAnswer = document.querySelector('.step-answer').value.trim();
    if (!userAnswer) return;
  }

  step.innerHTML =
    '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + quizData.questions.length + ' 题</div>' +
    '<div class="step-card step-check">' +
    '<div class="step-question">' + escapeHtml(question.stem) + '</div>' +
    '<div class="step-label">📝 你的作答</div>' +
    '<div class="step-user-answer">' + escapeHtml(userAnswer) + '</div>' +
    '<div class="step-label">🤖 AI 批改中...</div>' +
    '<div class="step-ai-loading">AI 正在评阅你的答案，请稍候...</div>' +
    '</div>';

  if (question.type === 'mc') {
    gradeMultipleChoice(idx, qNum, userAnswer, step);
  } else {
    gradeOpenEnded(idx, qNum, userAnswer, step);
  }
}

function gradeMultipleChoice(idx, qNum, userAnswer, step) {
  var question = quizData.questions[idx];
  var correctMatch = question.standardAnswer.match(/正确答案[：:]\s*([A-D])/i);
  var correctLabel = correctMatch ? correctMatch[1].toUpperCase() : '';
  var isCorrect = userAnswer === correctLabel;
  var resultText = isCorrect
    ? '✓ AI 判断：回答正确（你选了 ' + userAnswer + '，正确答案 ' + correctLabel + '）'
    : '✗ AI 判断：回答错误（你选了 ' + userAnswer + '，正确答案 ' + correctLabel + '）';
  var resultClass = isCorrect ? 'grade-correct' : 'grade-wrong';
  var aiResult = (correctLabel ? '判断：' + (isCorrect ? '正确' : '错误') + '\n正确答案：' + correctLabel + '\n' : '')
    + question.standardAnswer;

  step.innerHTML =
    '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + quizData.questions.length + ' 题</div>' +
    '<div class="step-card step-check">' +
    '<div class="step-question">' + escapeHtml(question.stem) + '</div>' +
    '<div class="step-label">📝 你的作答</div>' +
    '<div class="step-user-answer">' + escapeHtml(userAnswer) + '</div>' +
    '<div class="grading-result ' + resultClass + '">' + resultText + '</div>' +
    '<div class="step-correct-answer">' + escapeHtml(aiResult) + '</div>' +
    '<div class="step-actions">' +
    '<button class="btn btn-primary" id="btn-next-question">下一题 →</button>' +
    '</div>' +
    '</div>';
  markResult(!isCorrect, userAnswer);
  document.getElementById('btn-next-question').addEventListener('click', advanceOrSummary);
}

function gradeOpenEnded(idx, qNum, userAnswer, step) {
  var question = quizData.questions[idx];
  var gradingPrompt =
    '你是一位严格的考试批改老师。请批改以下学生的作答。\n\n' +
    '【题目】\n' + question.stem + '\n\n' +
    '【标准答案】\n' + question.standardAnswer + '\n\n' +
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
      step.innerHTML =
        '<div class="step-progress">第 <strong>' + qNum + '</strong> / ' + quizData.questions.length + ' 题</div>' +
        '<div class="step-card step-check">' +
        '<div class="step-question">' + escapeHtml(question.stem) + '</div>' +
        '<div class="step-label">📝 你的作答</div>' +
        '<div class="step-user-answer">' + escapeHtml(userAnswer) + '</div>' +
        '<div class="grading-result ' + ((isCorrect ? 'grade-correct' : 'grade-wrong')) + '">' +
        (isCorrect ? '✓ AI 判断：回答正确' : (isWrong ? '✗ AI 判断：回答错误' : 'AI 判断结果未知')) +
        '</div>' +
        '<div class="step-correct-answer">' + escapeHtml(aiResult) + '</div>' +
        '<div class="step-actions">' +
        '<button class="btn btn-primary" id="btn-next-question">下一题 →</button>' +
        '</div>' +
        '</div>';
      markResult(!isCorrect, userAnswer);
      document.getElementById('btn-next-question').addEventListener('click', advanceOrSummary);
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
    saveWrongToDb(question.stem, question.standardAnswer, userAnswer);
  }
  quizData.currentIndex++;
}

function advanceOrSummary() {
  if (quizData.currentIndex >= quizData.questions.length) {
    showQuizSummary();
  } else {
    showCurrentQuestion();
  }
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
