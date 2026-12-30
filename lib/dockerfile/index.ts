export interface TemplateVariables {
	[variable: string]: string;
}

const variablePattern = /%%([A-Z][A-Z_]+)%%/g;

/**
 * Proccess a dockerfile template, replacing variables with their values.
 *
 * Variables have the format %% VARIABLE_NAME %%, where the variable name
 * starts with an uppercase letter and then uppercase letters or underscores.
 *
 * Lines that are Dockerfile comments are not processed, but included in the output.
 *
 * @param { String } body The dockerfile template contents.
 * @param { Object } variables Variable names and their replacement values as key - value pairs.
 *
 * Examples:
 * process('FROM %%BASE_IMAGE%%', { 'BASE_IMAGE': 'debian')
 * => 'FROM debian'
 *
 * process('# %%BASE_IMAGE%% is not replaced in comments', { 'BASE_IMAGE': 'debian' })
 * => '# %%BASE_IMAGE%% is not replaced in comments'
 */
export function process(
	template: string,
	variables: TemplateVariables,
): string {
	return template
		.split('\n')
		.map((line) => {
			// The '#' symbol is interpreted as a comment only at the start of the line
			return !line.startsWith('#')
				? line.replace(variablePattern, (_match, name: string) => {
						if (!Object.prototype.hasOwnProperty.call(variables, name)) {
							throw new ReferenceError(`${name} is not defined`);
						}
						// Callers may pass a variable that has no value
						return variables[name] ?? '';
					})
				: line;
		})
		.join('\n');
}
