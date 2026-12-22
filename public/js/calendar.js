(function () {
  document.addEventListener('DOMContentLoaded', function () {
    const calendarEl = document.getElementById('calendar');
    if (!calendarEl) return;

    let tasksByDate = {};
    try {
      tasksByDate = JSON.parse(document.getElementById('calendar-data').textContent || '{}');
    } catch (e) {
      tasksByDate = {};
    }

    const themeColors = {
      High: '#f97316',
      Medium: '#3b82f6',
      Low: '#8b5cf6',
      Completed: '#22c55e',
      Overdue: '#ef4444',
    };

    function getLocalDateKey(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    const todayKey = getLocalDateKey(new Date());
    const allEvents = [];

    Object.keys(tasksByDate).forEach(function (dateKey) {
      (tasksByDate[dateKey] || []).forEach(function (task) {
        const priority = ['High', 'Medium', 'Low'].includes(task.priority) ? task.priority : 'Medium';
        const isCompleted = task.status === 'Completed';
        const isOverdue = !isCompleted && dateKey < todayKey;

        const statusLabel = isOverdue ? 'Overdue' : isCompleted ? 'Completed' : 'Pending';
        const statusClass = isOverdue
          ? 'badge-overdue'
          : isCompleted
          ? 'badge-completed'
          : 'badge-pending';
        const priorityClass = `badge-${priority.toLowerCase()}`;
        const borderColor = isOverdue
          ? themeColors.Overdue
          : isCompleted
          ? themeColors.Completed
          : themeColors[priority];

        allEvents.push({
          title: task.title,
          start: dateKey,
          allDay: true,
          extendedProps: {
            taskId: task.id,
            priority: priority,
            priorityClass: priorityClass,
            statusLabel: statusLabel,
            statusClass: statusClass,
            borderColor: borderColor,
            description: task.description || '',
            dueDate: dateKey,
          },
        });
      });
    });

    const modal = document.getElementById('task-modal');
    const modalTitle = document.getElementById('modal-task-title');
    const modalBadges = document.getElementById('modal-task-badges');
    const modalDate = document.getElementById('modal-task-date');
    const modalDesc = document.getElementById('modal-task-desc');
    const modalEditLink = document.getElementById('modal-edit-link');
    const modalCloseBtn = document.getElementById('modal-close-btn');
    const modalDismissBtn = document.getElementById('modal-dismiss-btn');
    let lastFocusedEl = null;

    function openTaskModal(event) {
      const props = event.extendedProps;
      lastFocusedEl = document.activeElement;
      modalTitle.textContent = event.title;
      modalDate.textContent = props.dueDate;
      modalDesc.textContent = props.description || 'No description provided.';
      modalEditLink.href = props.taskId ? `/todo/edit/${encodeURIComponent(props.taskId)}` : '/todo';

      modalBadges.innerHTML = '';
      const prioBadge = document.createElement('span');
      prioBadge.className = `priority-badge ${props.priorityClass}`;
      prioBadge.textContent = `${props.priority} Priority`;

      const statusBadge = document.createElement('span');
      statusBadge.className = `status-badge ${props.statusClass}`;
      statusBadge.textContent = props.statusLabel;

      modalBadges.appendChild(prioBadge);
      modalBadges.appendChild(statusBadge);

      modal.hidden = false;
      modal.classList.add('open');
      modalCloseBtn.focus();
    }

    function closeTaskModal() {
      modal.classList.remove('open');
      modal.hidden = true;
      if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
        lastFocusedEl.focus();
      }
    }

    if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeTaskModal);
    if (modalDismissBtn) modalDismissBtn.addEventListener('click', closeTaskModal);
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeTaskModal();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && modal.classList.contains('open')) {
        closeTaskModal();
      }
    });

    if (typeof FullCalendar === 'undefined') {
      calendarEl.textContent =
        'Calendar library failed to load. Please check your internet connection and refresh.';
      return;
    }

    const calendar = new FullCalendar.Calendar(calendarEl, {
      initialView: 'dayGridMonth',
      contentHeight: 'auto',
      events: allEvents,
      nowIndicator: true,
      headerToolbar: {
        left: 'prev,next today',
        center: 'title',
        right: 'dayGridMonth,listWeek',
      },
      eventContent: function (arg) {
        const props = arg.event.extendedProps;

        const container = document.createElement('div');
        container.className = 'event-container';
        container.style.borderLeft = `4px solid ${props.borderColor}`;

        const titleEl = document.createElement('div');
        titleEl.className = 'event-title';
        titleEl.textContent = arg.event.title;

        const badgesEl = document.createElement('div');
        badgesEl.className = 'event-badges';

        const prioBadge = document.createElement('span');
        prioBadge.className = `priority-badge ${props.priorityClass}`;
        prioBadge.textContent = props.priority;

        const statusBadge = document.createElement('span');
        statusBadge.className = `status-badge ${props.statusClass}`;
        statusBadge.textContent = props.statusLabel;

        badgesEl.appendChild(prioBadge);
        badgesEl.appendChild(statusBadge);
        container.appendChild(titleEl);
        container.appendChild(badgesEl);

        return { domNodes: [container] };
      },
      eventDidMount: function (info) {
        const props = info.event.extendedProps;
        info.el.setAttribute(
          'title',
          `${info.event.title} (${props.priority} - ${props.statusLabel})`
        );
      },
      eventClick: function (info) {
        openTaskModal(info.event);
      },
    });

    calendar.render();

    const filterButtons = document.querySelectorAll('.filter-btn');
    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const priority = btn.getAttribute('data-filter');
        filterButtons.forEach(function (b) {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        const filtered =
          priority === 'All'
            ? allEvents
            : allEvents.filter(function (e) {
                return e.extendedProps.priority === priority;
              });
        calendar.removeAllEvents();
        calendar.addEventSource(filtered);
      });
    });
  });
})();
