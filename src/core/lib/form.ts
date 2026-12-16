/**
 * Lee un campo directo del formulario al enviarlo. Los formularios que el
 * navegador puede autocompletar no usan campos controlados: algunos gestores
 * los rellenan sin avisar a React, y un campo controlado los vería vacíos y
 * borraría el valor.
 */
export function formValue(form: HTMLFormElement, name: string): string {
  return String(new FormData(form).get(name) ?? "");
}
