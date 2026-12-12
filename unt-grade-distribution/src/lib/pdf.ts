import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { GRADE_ORDER, toChartData } from "@/lib/grades";
import type { CartItem } from "@/lib/types";

export function downloadCartPDF(items: CartItem[]) {
  const doc = new jsPDF({ orientation: "landscape" });

  doc.setFontSize(20);
  doc.setTextColor(27, 94, 32);
  doc.text("UNT Grade Distribution — Saved Courses", 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(`Generated ${new Date().toLocaleDateString()}`, 14, 25);

  const body = items.map((item) => [
    `${item.prefix} ${item.number}`,
    item.title,
    item.gpa !== null ? item.gpa.toFixed(2) : "N/A",
    item.sectionCount.toString(),
    item.totalEnroll.toLocaleString(),
    ...toChartData(item).map(({ percentage }) => item.totalEnroll > 0 ? `${percentage}%` : "—"),
  ]);

  autoTable(doc, {
    startY: 30,
    head: [["Course", "Title", "GPA", "Sections", "Enrolled", ...GRADE_ORDER.map(grade => `%${grade}`)]],
    body,
    styles: { fontSize: 9, cellPadding: { horizontal: 2, vertical: 3 } },
    headStyles: {
      fillColor: [27, 94, 32],
      textColor: 255,
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: [232, 245, 233] },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 28 },
      1: { cellWidth: 55 },
      2: { halign: "center", cellWidth: 18 },
      3: { halign: "center", cellWidth: 20 },
      4: { halign: "center", cellWidth: 22 },
    },
  });

  doc.save("unt-grades-saved-courses.pdf");
}
