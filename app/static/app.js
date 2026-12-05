const $ = id => document.getElementById(id);
let state = null;
let busy = false;

async function api(path, payload) {
  const options = payload === undefined ? {} : {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)
  };
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function render(nextState) {
  const changedQuestion = nextState.question?.id !== state?.question?.id;
  state = nextState;
  const active = Boolean(state?.active);
  $('intro').hidden = active;
  $('quiz').hidden = !active || state.complete;
  $('results').hidden = !active || !state.complete;
  $('restart').hidden = !active;
  $('error').hidden = true;
  renderTopics(active ? state.topic_performance || [] : [], Boolean(state?.complete));
  if (!active) return;
  if (state.complete) {
    $('result-heading').textContent = `${state.score} out of ${state.total} correct.`;
    $('result-copy').textContent = `You completed ${state.warmup} warm-up questions and five questions with predictions.`;
    const rows = state.history.filter(row => row.probability !== null);
    $('result-rows').replaceChildren(...rows.map(row => {
      const tr = document.createElement('tr');
      for (const value of [row.question_number, `${Math.round(row.probability * 100)}%`, row.correct ? 'Correct' : 'Incorrect']) {
        const td = document.createElement('td'); td.textContent = value; tr.appendChild(td);
      }
      return tr;
    }));
    $('results').scrollIntoView({block: 'start'});
    return;
  }
  const q = state.question;
  const warmup = q.probability === null;
  $('question-count').textContent = `Question ${q.number} of ${state.total}`;
  $('phase').textContent = warmup ? `Warm-up ${q.number} of ${state.warmup}` : 'Prediction';
  $('progress').max = state.total;
  $('progress').value = state.answered;
  $('prediction').replaceChildren();
  if (warmup) {
    $('prediction').textContent = `Getting to know your answers. Predictions start at question ${state.warmup + 1}.`;
  } else {
    const strong = document.createElement('strong');
    strong.textContent = `${Math.round(q.probability * 100)}%`;
    $('prediction').append(strong, 'estimated chance of a correct answer');
  }
  $('question-image').src = q.image;
  document.querySelectorAll('input[name=choice]').forEach(input => {
    input.checked = state.feedback ? input.value === String('ABCD'.indexOf(state.feedback.selected_option)+1) : false;
    input.disabled = Boolean(state.feedback);
  });
  $('feedback').hidden = !state.feedback;
  $('submit').hidden = Boolean(state.feedback);
  $('submit').disabled = true;
  $('next').hidden = !state.feedback;
  $('next').textContent = state.answered === state.total ? 'See results' : 'Next question';
  if (state.feedback) {
    $('feedback').className = state.feedback.correct ? 'correct' : 'incorrect';
    $('feedback').textContent = state.feedback.correct ? `Correct. The answer is ${state.feedback.correct_option}.`
      : `Not quite. The correct answer is ${state.feedback.correct_option}.`;
  }
  if (changedQuestion) $('quiz').scrollIntoView({block: 'start'});
}

function renderTopics(topics, complete) {
  $('topic-panel').hidden = topics.length === 0;
  if (complete) $('topic-panel').open = true;
  if (!topics.length) $('topic-panel').open = false;
  const ns = 'http://www.w3.org/2000/svg';
  $('topic-chart').replaceChildren(...topics.map(topic => {
    const row = document.createElement('div'); row.className = 'topic-row';
    const header = document.createElement('div'); header.className = 'topic-label';
    const name = document.createElement('strong'); name.textContent = topic.name;
    const count = document.createElement('span');
    count.textContent = `${topic.correct}/${topic.attempted} correct · ${Math.round(topic.accuracy*100)}%`;
    header.append(name, count);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 16'); svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${topic.name}: ${topic.correct} correct and ${topic.incorrect} incorrect answers`);
    const correct = document.createElementNS(ns, 'rect');
    correct.setAttribute('x', '0'); correct.setAttribute('width', String(topic.accuracy*1000));
    correct.setAttribute('height', '16'); correct.setAttribute('class', 'bar-correct');
    const incorrect = document.createElementNS(ns, 'rect');
    incorrect.setAttribute('x', String(topic.accuracy*1000));
    incorrect.setAttribute('width', String((1-topic.accuracy)*1000));
    incorrect.setAttribute('height', '16'); incorrect.setAttribute('class', 'bar-incorrect');
    svg.append(correct, incorrect); row.append(header, svg);
    if (topic.small_sample) {
      const note = document.createElement('span'); note.className = 'topic-sample';
      note.textContent = 'Few answers so far'; row.append(note);
    }
    return row;
  }));
  const comparable = topics.filter(topic => topic.attempted >= 3).sort((a,b) => a.accuracy-b.accuracy);
  if (!comparable.length) {
    $('topic-insight').textContent = 'Answer at least three questions in a topic before comparing its score.';
  } else if (comparable[0].accuracy === 1) {
    $('topic-insight').textContent = 'You answered every question correctly in the topics with at least three attempts.';
  } else {
    const lowest = comparable.filter(topic => topic.accuracy === comparable[0].accuracy);
    $('topic-insight').textContent = `Lowest score in this quiz: ${lowest.map(topic => topic.name).join(', ')}. These may be useful topics to practise next.`;
  }
}

async function perform(action) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(button => button.disabled = true);
  try { render(await action()); }
  catch (error) { $('error').textContent = error.message; $('error').hidden = false; }
  finally {
    busy = false;
    document.querySelectorAll('button').forEach(button => button.disabled = false);
    $('submit').disabled = !document.querySelector('input[name=choice]:checked');
  }
}

const start = () => perform(() => api('/api/session', {}));
$('start').addEventListener('click', start);
$('again').addEventListener('click', start);
$('restart').addEventListener('click', start);
$('choices').addEventListener('change', () => { $('submit').disabled = busy; });
$('submit').addEventListener('click', () => {
  const selected = document.querySelector('input[name=choice]:checked');
  if (selected) perform(() => api('/api/answer', {question_id: state.question.id, choice: Number(selected.value)}));
});
$('next').addEventListener('click', () => perform(() => api('/api/next', {})));
$('question-image').addEventListener('error', () => {
  $('error').textContent = 'The question image could not load. Check that the model/images folder is included.';
  $('error').hidden = false;
});

async function initialise() {
  try {
    const [info, session] = await Promise.all([api('/api/model'), api('/api/session')]);
    $('warmup-count').textContent = info.history_length;
    $('model-history').textContent = info.history_length;
    const metrics = document.createElement('p');
    metrics.textContent = `Held-out test results: AUC ${info.test.roc_auc.toFixed(3)} · Accuracy ${(info.test.accuracy*100).toFixed(1)}% · Log loss ${info.test.log_loss.toFixed(3)}.`;
    $('model-metrics').appendChild(metrics);
    render(session);
  } catch (error) {
    $('error').textContent = `Could not connect to the model: ${error.message}`;
    $('error').hidden = false;
    $('start').disabled = true;
  }
}
initialise();
