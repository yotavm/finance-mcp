import {
  credentialFields,
  providers,
  type CredentialField,
} from '../../providers.js';

export function BankCredentials({
  company,
  dynamic = false,
}: {
  company?: string;
  dynamic?: boolean;
}) {
  const fields = dynamic
    ? (Object.keys(credentialFields) as CredentialField[])
    : providers.find((p) => p.id === company)!.fields;
  return (
    <>
      {fields.map((name) => {
        const field = credentialFields[name];
        return (
          <label
            key={name}
            data-credential-field={dynamic ? name : undefined}
            hidden={dynamic}
          >
            {field.label}
            <input
              name={name}
              type={field.type}
              maxLength={field.maxLength}
              autoComplete={name === 'password' ? 'new-password' : 'off'}
              disabled={dynamic}
              pattern={name === 'card6Digits' ? '[0-9]{6}' : undefined}
            />
          </label>
        );
      })}
    </>
  );
}
