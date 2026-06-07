/* ====== 测验：逐题作答交互 ====== */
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
  fetch(API_BASE + '/api/grade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: question.stem,
      standard_answer: question.standardAnswer,
      user_answer: userAnswer
    })
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var aiResult = data.result || '批改失败，请重试';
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

function markResult(isWrong, userAnswer) {
  var question = quizData.questions[quizData.currentIndex];
  quizData.results[quizData.currentIndex] = {
    userAnswer: userAnswer,
    isWrong: isWrong
  };
  if (quizData.isRedo) {
    if (!isWrong) {
      deleteWrongFromDb(question.wrongId);
    }
  } else {
    if (isWrong) {
      saveWrongToDb(question.fullText, question.standardAnswer, userAnswer);
    }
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

function deleteWrongFromDb(wrongId) {
  fetch(API_BASE + '/api/wrong_answer/' + wrongId, {
    method: 'DELETE'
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
  if (quizData.isRedo) {
    document.getElementById('btn-retry').addEventListener('click', startRedoQuiz);
  } else {
    document.getElementById('btn-retry').addEventListener('click', startQuiz);
  }
  document.getElementById('btn-new-quiz').addEventListener('click', function () {
    quizData.isRedo = false;
    generateAndShowQuiz();
  });
  saveQuizSession(right);
}

function saveQuizSession(correctCount) {
  var quizType;
  if (quizData.isRedo) {
    quizType = 'redo';
  } else {
    var allMc = quizData.questions.every(function(q) { return q.type === 'mc'; });
    var allOpen = quizData.questions.every(function(q) { return q.type === 'open'; });
    if (allMc) quizType = 'all_mc';
    else if (allOpen) quizType = 'all_open';
    else quizType = 'mixed';
  }
  fetch(API_BASE + '/api/quiz_session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      total_questions: quizData.questions.length,
      correct_count: correctCount,
      quiz_type: quizType
    })
  }).catch(function () {});
}
