(function () {
  const PRIORITY_RANK = { High: 1, Medium: 2, Low: 3 };

  function showFeedback(message, type) {
    const container = document.getElementById('dashboard-feedback');
    if (!container) return;
    container.innerHTML = '';
    if (!message) return;

    const kind = type || 'info';
    const alertEl = document.createElement('div');
    alertEl.className = `alert alert-${kind}`;
    alertEl.setAttribute('role', kind === 'error' ? 'alert' : 'status');

    const span = document.createElement('span');
    span.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'alert-close';
    closeBtn.setAttribute('aria-label', 'Dismiss message');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function () {
      alertEl.remove();
    });

    alertEl.appendChild(span);
    alertEl.appendChild(closeBtn);
    container.appendChild(alertEl);
  }

  function updateEmptyStates() {
    const pendingCards = document.getElementById('pending-cards');
    const completedCards = document.getElementById('completed-cards');
    const pendingEmpty = document.getElementById('pending-empty');
    const completedEmpty = document.getElementById('completed-empty');

    if (pendingCards && pendingEmpty) {
      pendingEmpty.style.display = pendingCards.children.length === 0 ? 'block' : 'none';
    }
    if (completedCards && completedEmpty) {
      completedEmpty.style.display = completedCards.children.length === 0 ? 'block' : 'none';
    }
  }

  function insertCardSorted(container, card) {
    if (!container) return;
    const targetRank = PRIORITY_RANK[card.dataset.priority] || 2;
    const children = Array.from(container.children);
    const insertBefore = children.find(function (child) {
      const rank = PRIORITY_RANK[child.dataset.priority] || 2;
      return rank > targetRank;
    });
    if (insertBefore) {
      container.insertBefore(card, insertBefore);
    } else {
      container.appendChild(card);
    }
  }

  function applyCardState(card, completed, isOverdue) {
    const overdueBadge = card.querySelector('.overdue-badge');
    const meta = card.querySelector('.task-meta');
    let completedBadge = card.querySelector('.badge-completed');

    if (completed) {
      card.classList.remove('pending-box', 'is-overdue');
      card.classList.add('completed-box', 'completed-task');
      if (overdueBadge) overdueBadge.style.display = 'none';
      if (!completedBadge && meta) {
        completedBadge = document.createElement('span');
        completedBadge.className = 'badge badge-completed';
        completedBadge.textContent = 'Completed';
        meta.insertBefore(completedBadge, meta.children[1] || null);
      }
    } else {
      card.classList.remove('completed-box', 'completed-task');
      card.classList.add('pending-box');
      if (isOverdue) {
        card.classList.add('is-overdue');
        if (overdueBadge) overdueBadge.style.display = 'inline-flex';
      } else {
        card.classList.remove('is-overdue');
        if (overdueBadge) overdueBadge.style.display = 'none';
      }
      if (completedBadge) completedBadge.remove();
    }
  }

  function clearTaskNotificationRecord(taskId) {
    try {
      localStorage.removeItem(`notified_${taskId}`);
    } catch (e) {}
  }

  async function toggleStatus(todoId, checkboxElem) {
    const isCompleted = checkboxElem.checked;
    const card = checkboxElem.closest('.glass-card');
    const originalParent = card.parentElement;
    const originalNextSibling = card.nextElementSibling;
    const wasOverdue = card.dataset.overdue === 'true';
    const pendingCards = document.getElementById('pending-cards');
    const completedCards = document.getElementById('completed-cards');

    checkboxElem.disabled = true;

    applyCardState(card, isCompleted, wasOverdue);
    const targetContainer = isCompleted ? completedCards : pendingCards;
    insertCardSorted(targetContainer, card);
    updateEmptyStates();

    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';

    try {
      const res = await fetch(`/toggle-status/${encodeURIComponent(todoId)}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
      });

      const data = await res.json().catch(function () {
        return null;
      });
      if (!res.ok || !data || !data.success) {
        throw new Error((data && data.message) || 'Failed to update task status.');
      }

      card.dataset.overdue = data.isOverdue ? 'true' : 'false';
      applyCardState(card, data.status === 'Completed', Boolean(data.isOverdue));

      const totalEl = document.getElementById('stat-total');
      const compEl = document.getElementById('stat-completed');
      const pendEl = document.getElementById('stat-pending');
      if (totalEl) totalEl.textContent = String(data.total);
      if (compEl) compEl.textContent = String(data.completed);
      if (pendEl) pendEl.textContent = String(data.pending);

      if (data.status === 'Completed') {
        clearTaskNotificationRecord(todoId);
      }
    } catch (err) {
      checkboxElem.checked = !isCompleted;
      applyCardState(card, !isCompleted, wasOverdue);
      if (originalNextSibling && originalNextSibling.parentElement === originalParent) {
        originalParent.insertBefore(card, originalNextSibling);
      } else {
        originalParent.appendChild(card);
      }
      updateEmptyStates();
      showFeedback(err.message || 'Could not update task status. Changes reverted.', 'error');
    } finally {
      checkboxElem.disabled = false;
    }
  }

  function getLocalDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.alert-close').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.parentElement) btn.parentElement.remove();
      });
    });

    document.querySelectorAll('.task-checkbox').forEach(function (checkbox) {
      checkbox.addEventListener('change', function () {
        const taskId = checkbox.getAttribute('data-task-id');
        if (taskId) {
          toggleStatus(taskId, checkbox);
        }
      });
    });

    document.querySelectorAll('.delete-task-form').forEach(function (form) {
      form.addEventListener('submit', function () {
        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Deleting...';
        }
      });
    });

    let pendingTasksList = [];
    try {
      const dataEl = document.getElementById('pending-tasks-data');
      pendingTasksList = dataEl ? JSON.parse(dataEl.textContent) : [];
    } catch (e) {
      pendingTasksList = [];
    }

    const reminderBtn = document.getElementById('reminder-btn');
    const reminderBtnText = reminderBtn ? reminderBtn.querySelector('span') : null;

    function updateReminderBtnUI() {
      if (!reminderBtn || !reminderBtnText) return;
      const supported = 'Notification' in window;
      const isEnabled =
        supported &&
        Notification.permission === 'granted' &&
        localStorage.getItem('remindersEnabled') === 'true';

      reminderBtn.setAttribute('aria-pressed', isEnabled ? 'true' : 'false');
      if (isEnabled) {
        reminderBtn.style.borderColor = '#f59e0b';
        reminderBtn.style.color = '#b45309';
        reminderBtnText.textContent = 'Disable Reminders';
      } else {
        reminderBtn.style.borderColor = '#94a3b8';
        reminderBtn.style.color = '#475569';
        reminderBtnText.textContent = 'Enable Reminders';
      }
    }

    function checkAndNotify() {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (localStorage.getItem('remindersEnabled') !== 'true') return;

      const now = new Date();
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const tomorrowKey = getLocalDateKey(tomorrow);
      const todayKey = getLocalDateKey(now);

      pendingTasksList.forEach(function (task) {
        if (!task || !task._id) return;
        if (!task.dueDateKey && !task.reminder) return;

        let shouldNotify = false;
        let messageBody = '';

        if (task.reminder) {
          const reminderTime = new Date(task.reminder);
          if (!Number.isNaN(reminderTime.getTime()) && reminderTime.getTime() <= now.getTime() + 15 * 60 * 1000) {
            shouldNotify = true;
            messageBody = `Reminder for "${task.title}"`;
          }
        }

        if (!shouldNotify && task.dueDateKey && task.dueDateKey <= tomorrowKey) {
          shouldNotify = true;
          if (task.dueDateKey < todayKey) {
            messageBody = `Task "${task.title}" is overdue (due ${task.dueDateKey}).`;
          } else if (task.dueDateKey === todayKey) {
            messageBody = `Task "${task.title}" is due today.`;
          } else {
            messageBody = `Task "${task.title}" is due tomorrow (${task.dueDateKey}).`;
          }
        }

        if (!shouldNotify) return;

        const notifiedKey = `notified_${task._id}`;
        const signature = `${task.dueDateKey || ''}|${task.reminder || ''}`;
        if (localStorage.getItem(notifiedKey) !== signature) {
          try {
            new Notification('Todo Reminder', { body: messageBody });
            localStorage.setItem(notifiedKey, signature);
          } catch (e) {}
        }
      });
    }

    if (reminderBtn) {
      reminderBtn.addEventListener('click', function () {
        const currentlyEnabled = localStorage.getItem('remindersEnabled') === 'true';

        if (currentlyEnabled) {
          localStorage.setItem('remindersEnabled', 'false');
          updateReminderBtnUI();
          showFeedback('Browser reminders have been disabled.', 'info');
          return;
        }

        if (!('Notification' in window)) {
          showFeedback('This browser does not support desktop notifications.', 'error');
          return;
        }

        if (Notification.permission === 'granted') {
          localStorage.setItem('remindersEnabled', 'true');
          updateReminderBtnUI();
          showFeedback('Reminders enabled! You will be notified while this tab is open.', 'success');
          checkAndNotify();
        } else if (Notification.permission !== 'denied') {
          Notification.requestPermission().then(function (permission) {
            if (permission === 'granted') {
              localStorage.setItem('remindersEnabled', 'true');
              updateReminderBtnUI();
              showFeedback('Reminders enabled! You will be notified while this tab is open.', 'success');
              checkAndNotify();
            } else {
              localStorage.setItem('remindersEnabled', 'false');
              updateReminderBtnUI();
              showFeedback('Notification permission was not granted. Reminders remain disabled.', 'error');
            }
          });
        } else {
          showFeedback('Notification permissions are blocked in your browser settings.', 'error');
        }
      });
    }

    updateReminderBtnUI();
    if (
      'Notification' in window &&
      Notification.permission === 'granted' &&
      localStorage.getItem('remindersEnabled') === 'true'
    ) {
      checkAndNotify();
    }
  });
})();
