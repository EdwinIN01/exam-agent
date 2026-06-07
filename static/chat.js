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
