/* ====== 智能问答面板 ====== */
var chatMessages = [];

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

function sendMessage() {
  var input = document.querySelector('.chat-input');
  var question = input.value.trim();
  if (!question) return;
  input.value = '';
  var history = chatMessages.slice(-10).map(function(m) {
    return { role: m.role, content: m.text };
  });
  addChatBubble('user', question);

  var chatArea = document.querySelector('.chat-area');
  var loadingWrapper = document.createElement('div');
  loadingWrapper.className = 'chat-message assistant';
  loadingWrapper.innerHTML =
    '<div class="chat-label">AI 助教</div>' +
    '<div class="chat-bubble assistant chat-loading-bubble">AI 正在思考...</div>';
  chatArea.appendChild(loadingWrapper);
  chatArea.scrollTop = chatArea.scrollHeight;
  var bubble = loadingWrapper.querySelector('.chat-bubble');
  chatMessages.push({ role: 'assistant', text: 'AI 正在思考...' });

  fetch(API_BASE + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: question, history: history })
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      bubble.classList.remove('chat-loading-bubble');
      var answer = data.answer || '（未获取到回答）';
      bubble.innerHTML = escapeHtml(answer).replace(/\n/g, '<br>');
      chatMessages[chatMessages.length - 1] = { role: 'assistant', text: answer };
    })
    .catch(function () {
      bubble.classList.remove('chat-loading-bubble');
      bubble.innerHTML = '请求失败，请检查后端服务是否启动。';
      chatMessages[chatMessages.length - 1] = { role: 'assistant', text: '请求失败' };
    });
}

function addChatBubble(role, text) {
  var chatArea = document.querySelector('.chat-area');
  if (chatMessages.length === 0) chatArea.innerHTML = '';
  var wrapper = document.createElement('div');
  wrapper.className = 'chat-message ' + role;
  var label = role === 'user' ? '你' : 'AI 助教';
  var content = escapeHtml(text).replace(/\n/g, '<br>');
  wrapper.innerHTML =
    '<div class="chat-label">' + label + '</div>' +
    '<div class="chat-bubble ' + role + '">' + content + '</div>';
  chatArea.appendChild(wrapper);
  chatArea.scrollTop = chatArea.scrollHeight;
  chatMessages.push({ role: role, text: text });
  return wrapper;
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
