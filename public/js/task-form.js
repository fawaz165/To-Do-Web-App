(function () {
  document.addEventListener('DOMContentLoaded', function () {
    const createForm = document.getElementById('create-task-form');
    if (createForm) {
      createForm.addEventListener('submit', function () {
        const btn = document.getElementById('create-task-submit');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Saving...';
        }
      });
    }

    const editForm = document.getElementById('edit-task-form');
    if (editForm) {
      editForm.addEventListener('submit', function () {
        const btn = document.getElementById('edit-task-submit');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Updating...';
        }
      });
    }
  });
})();
