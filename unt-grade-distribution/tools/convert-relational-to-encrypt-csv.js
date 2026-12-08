#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const { ENCRYPT_CSV_HEADER } = require('./encrypt-data');

const DATA_DIR = path.join(__dirname, '..', 'prisma', 'data');
const SOURCE_DIR = path.join(DATA_DIR, 'relational');
const OUT_FILE = path.join(DATA_DIR, 'combined_for_encrypt.csv');

const SOURCES = {
  courses: { file: 'courses_rows.csv', columns: ['id', 'prefix', 'number', 'title'] },
  instructors: { file: 'instructors_rows.csv', columns: ['id', 'first_name', 'last_name'] },
  sections: {
    file: 'sections_rows.csv',
    columns: ['course_id', 'section_number', 'instructor_id', 'grade_a', 'grade_b', 'grade_c', 'grade_d', 'grade_f', 'grade_p', 'grade_np', 'grade_w', 'grade_i', 'year', 'term'],
  },
};

function quoteCell(s) {
  if (s == null) return '';
  const str = String(s);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function requireColumns(name, rows) {
  const { file, columns } = SOURCES[name];
  const missing = rows.length > 0 ? columns.filter((column) => !(column in rows[0])) : [];
  if (missing.length) throw new Error(`${file} is missing columns: ${missing.join(', ')}`);
}

function toEncryptRows({ courses, instructors, sections }) {
  requireColumns('courses', courses);
  requireColumns('instructors', instructors);
  requireColumns('sections', sections);

  const courseById = new Map(courses.map((r) => [String(r.id), r]));
  const instructorById = new Map(instructors.map((r) => [String(r.id), r]));

  return sections.map((s, index) => {
    const where = `${SOURCES.sections.file} row ${index + 2}`;
    const course = courseById.get(String(s.course_id));
    if (!course) throw new Error(`${where}: course_id ${s.course_id} is not in ${SOURCES.courses.file}`);
    if (!s.year || !s.term) throw new Error(`${where}: year and term are required`);

    let teacherName = 'Staff';
    if (s.instructor_id) {
      const instructor = instructorById.get(String(s.instructor_id));
      if (!instructor) throw new Error(`${where}: instructor_id ${s.instructor_id} is not in ${SOURCES.instructors.file}`);
      teacherName = instructor.last_name ? `${instructor.last_name},${instructor.first_name}` : instructor.first_name || 'Staff';
    }

    return [
      `${course.prefix} ${course.number} - ${course.title}`,
      s.section_number,
      teacherName,
      s.year,
      s.term,
      ...['a', 'b', 'c', 'd', 'f', 'p', 'np', 'w', 'i'].map((grade) => Number(s[`grade_${grade}`] || 0)),
    ];
  });
}

function main() {
  const read = (name) => {
    const file = path.join(SOURCE_DIR, SOURCES[name].file);
    if (!fs.existsSync(file)) throw new Error(`Missing expected file: ${file}`);
    return parse(fs.readFileSync(file, 'utf8'), { columns: true, skip_empty_lines: true, trim: true });
  };
  const rows = toEncryptRows({ courses: read('courses'), instructors: read('instructors'), sections: read('sections') });
  const lines = [ENCRYPT_CSV_HEADER, ...rows].map((row) => row.map(quoteCell).join(','));
  fs.writeFileSync(OUT_FILE, lines.join('\n'));
  console.log('Wrote combined CSV to', OUT_FILE);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { toEncryptRows };
