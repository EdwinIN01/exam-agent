/* ====== 测验：题目数据 ====== */
var quizData = { questions: [], results: [], currentIndex: 0 };

/* ====== 测验面板初始化与模式切换 ====== */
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

/* ====== 背诵提纲模式 ====== */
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

/* ====== 测验生成 ====== */
function initQuizMode() {
  var quizPanel = document.getElementById('mode-quiz');
  var modeActions = quizPanel.querySelector('.mode-actions');

  // 插入控制面板
  var controlsDiv = document.createElement('div');
  controlsDiv.className = 'quiz-controls';
  controlsDiv.id = 'quiz-controls';
  controlsDiv.innerHTML =
    '<div class="control-group">' +
    '<label class="control-label">出题数量：<strong id="count-display">3</strong> 题</label>' +
    '<input type="range" id="quiz-count" min="1" max="10" value="3" class="control-slider">' +
    '</div>' +
    '<div class="control-group">' +
    '<label class="control-label">题型选择：</label>' +
    '<div class="radio-group">' +
    '<label class="radio-item"><input type="radio" name="quiz-type" value="all_mc"> 全选择题</label>' +
    '<label class="radio-item"><input type="radio" name="quiz-type" value="all_open"> 全简答题</label>' +
    '<label class="radio-item"><input type="radio" name="quiz-type" value="mixed" checked> 混合</label>' +
    '</div>' +
    '</div>' +
    '<div class="control-group">' +
    '<label class="control-label">出题范围：</label>' +
    '<div class="doc-scope-list" id="doc-scope-list">' +
    '<p class="placeholder-text">加载文档列表中...</p>' +
    '</div>' +
    '</div>';
  quizPanel.insertBefore(controlsDiv, modeActions);

  // 滑块数值实时显示
  document.getElementById('quiz-count').addEventListener('input', function () {
    document.getElementById('count-display').textContent = this.value;
  });

  // 生成测验按钮 + 错题重做按钮
  modeActions.innerHTML =
    '<button class="btn btn-primary" id="btn-gen-quiz">生成测验</button>' +
    '<button class="btn btn-redo" id="btn-redo-quiz">📝 错题重做</button>';
  document.getElementById('btn-gen-quiz').addEventListener('click', generateAndShowQuiz);
  document.getElementById('btn-redo-quiz').addEventListener('click', startRedoQuiz);

  // 加载文档列表供出题范围选择
  loadDocScopeList();
}

function loadDocScopeList() {
  fetch(API_BASE + '/api/documents')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var docs = (data.documents || []).filter(function (d) { return d.status === 'completed'; });
      renderDocScopeList(docs);
    })
    .catch(function () {
      document.getElementById('doc-scope-list').innerHTML =
        '<p class="placeholder-text">文档列表加载失败</p>';
    });
}

function renderDocScopeList(docs) {
  var list = document.getElementById('doc-scope-list');
  if (docs.length === 0) {
    list.innerHTML = '<p class="placeholder-text">暂无已处理的文档，将使用全部知识库</p>';
    return;
  }
  var html = '<label class="checkbox-item"><input type="checkbox" class="doc-scope-all" checked> 全部文档</label>';
  for (var i = 0; i < docs.length; i++) {
    html += '<label class="checkbox-item"><input type="checkbox" class="doc-scope-item" value="' +
      docs[i].id + '" checked> ' + escapeHtml(docs[i].filename) + '</label>';
  }
  list.innerHTML = html;

  // 全选框联动
  var allCb = list.querySelector('.doc-scope-all');
  var itemCbs = list.querySelectorAll('.doc-scope-item');
  allCb.addEventListener('change', function () {
    itemCbs.forEach(function (cb) { cb.checked = allCb.checked; });
  });
  itemCbs.forEach(function (cb) {
    cb.addEventListener('change', function () {
      var allChecked = true;
      itemCbs.forEach(function (c) { if (!c.checked) allChecked = false; });
      allCb.checked = allChecked;
    });
  });
}

function generateAndShowQuiz() {
  quizData.isRedo = false;
  var content = document.querySelector('#mode-quiz .quiz-content');
  content.innerHTML =
    '<div class="quiz-loading">' +
    '<p class="quiz-loading-text">🤖 AI 正在出题<span class="loading-dots"></span></p>' +
    '<p class="quiz-loading-hint">大模型生成可能需要 10-30 秒，请耐心等待</p>' +
    '</div>';

  // 收集控制面板参数
  var count = parseInt(document.getElementById('quiz-count').value) || 3;
  var typeEl = document.querySelector('input[name="quiz-type"]:checked');
  var type = typeEl ? typeEl.value : 'mixed';

  var allCb = document.querySelector('.doc-scope-all');
  var docIds = null;
  if (allCb && !allCb.checked) {
    docIds = [];
    var checkedDocs = document.querySelectorAll('.doc-scope-item:checked');
    checkedDocs.forEach(function (cb) { docIds.push(parseInt(cb.value)); });
  }

  fetch(API_BASE + '/api/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question_count: count,
      question_type: type,
      doc_ids: docIds
    })
  })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      var rawText = data.quiz_content || '';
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

function startRedoQuiz() {
  var content = document.querySelector('#mode-quiz .quiz-content');
  content.innerHTML = '<p class="placeholder-text">正在加载错题...</p>';

  fetch(API_BASE + '/api/redo_quiz')
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (!data.questions || data.questions.length === 0) {
        content.innerHTML = '<p class="placeholder-text">暂无错题记录，去做一些测验吧！</p>';
        return;
      }

      var questions = [];
      for (var i = 0; i < data.questions.length; i++) {
        var wq = data.questions[i];
        var typeInfo = detectQuestionType(wq.question);
        questions.push({
          id: i + 1,
          stem: typeInfo.stem,
          fullText: wq.question,
          type: typeInfo.type,
          options: typeInfo.options,
          standardAnswer: wq.standard_answer,
          wrongId: wq.id
        });
      }

      quizData.questions = questions;
      quizData.results = [];
      quizData.currentIndex = 0;
      quizData.isRedo = true;
      buildQuizUI();
    })
    .catch(function () {
      content.innerHTML = '<p class="placeholder-text">加载错题失败，请检查后端服务。</p>';
    });
}
