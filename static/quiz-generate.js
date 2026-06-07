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
