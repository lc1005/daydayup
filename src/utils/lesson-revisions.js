(() => {
  const intervals = [1, 3, 7, 15, 30];

  window.lessonRevisionSchedule = startDate => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '')) return [];
    const currentDate = new Date(`${startDate}T00:00:00.000Z`);
    if (Number.isNaN(currentDate.getTime())) return [];

    const schedule = [{ date: startDate, stage: 0 }];
    intervals.forEach((interval, index) => {
      currentDate.setUTCDate(currentDate.getUTCDate() + interval);
      schedule.push({ date: currentDate.toISOString().slice(0, 10), stage: index + 1 });
    });
    return schedule;
  };

  window.lessonRevisionTitle = lesson => {
    const documentContent = new DOMParser().parseFromString(lesson.lesson || '', 'text/html');
    const title = (documentContent.body.textContent || '').trim().replace(/\s+/g, ' ');
    const fallback = `${lesson.category || ''} : ${lesson.sub_category || ''}`.trim();
    const name = title || fallback;
    return name.length > 100 ? `${name.slice(0, 97)}...` : name;
  };
})();
