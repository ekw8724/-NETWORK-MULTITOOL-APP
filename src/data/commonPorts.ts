export interface PortService {
  port: number;
  service: string;
  description: string;
  isCommon: boolean;
}

export const COMMON_PORTS: PortService[] = [
  { port: 20, service: 'FTP-DATA', description: 'File Transfer Protocol (Data)', isCommon: false },
  { port: 21, service: 'FTP', description: 'File Transfer Protocol (Control)', isCommon: true },
  { port: 22, service: 'SSH', description: 'Secure Shell / SFTP', isCommon: true },
  { port: 23, service: 'Telnet', description: 'Unencrypted text communications', isCommon: true },
  { port: 25, service: 'SMTP', description: 'Simple Mail Transfer Protocol', isCommon: true },
  { port: 53, service: 'DNS', description: 'Domain Name System', isCommon: true },
  { port: 67, service: 'DHCP', description: 'Dynamic Host Configuration Protocol', isCommon: false },
  { port: 80, service: 'HTTP', description: 'Hypertext Transfer Protocol', isCommon: true },
  { port: 110, service: 'POP3', description: 'Post Office Protocol v3', isCommon: true },
  { port: 123, service: 'NTP', description: 'Network Time Protocol', isCommon: false },
  { port: 143, service: 'IMAP', description: 'Internet Message Access Protocol', isCommon: true },
  { port: 161, service: 'SNMP', description: 'Simple Network Management Protocol', isCommon: false },
  { port: 389, service: 'LDAP', description: 'Lightweight Directory Access Protocol', isCommon: false },
  { port: 443, service: 'HTTPS', description: 'HTTP over TLS/SSL', isCommon: true },
  { port: 465, service: 'SMTPS', description: 'Secure SMTP over SSL', isCommon: true },
  { port: 587, service: 'SMTP Submission', description: 'Email message submission', isCommon: true },
  { port: 993, service: 'IMAPS', description: 'IMAP over TLS/SSL', isCommon: true },
  { port: 995, service: 'POP3S', description: 'POP3 over TLS/SSL', isCommon: true },
  { port: 1433, service: 'MSSQL', description: 'Microsoft SQL Server', isCommon: true },
  { port: 1521, service: 'Oracle', description: 'Oracle Database Listener', isCommon: false },
  { port: 3000, service: 'Node/Dev', description: 'Vite / React / Node development', isCommon: true },
  { port: 3306, service: 'MySQL', description: 'MySQL / MariaDB database', isCommon: true },
  { port: 3389, service: 'RDP', description: 'Remote Desktop Protocol', isCommon: true },
  { port: 5432, service: 'PostgreSQL', description: 'PostgreSQL database', isCommon: true },
  { port: 5900, service: 'VNC', description: 'Virtual Network Computing', isCommon: false },
  { port: 6379, service: 'Redis', description: 'Redis in-memory key-value store', isCommon: true },
  { port: 8000, service: 'HTTP-Alt', description: 'Common development server port', isCommon: true },
  { port: 8080, service: 'HTTP-Proxy', description: 'HTTP alternate / Tomcat / proxy', isCommon: true },
  { port: 8443, service: 'HTTPS-Alt', description: 'Alternative HTTPS service', isCommon: true },
  { port: 9000, service: 'Sonar/PHP', description: 'FastCGI / SonarQube', isCommon: false },
  { port: 9200, service: 'Elasticsearch', description: 'Elasticsearch REST API', isCommon: false },
  { port: 27017, service: 'MongoDB', description: 'MongoDB document database', isCommon: true },
];

export function getPortDescription(port: number): string {
  const match = COMMON_PORTS.find((p) => p.port === port);
  return match ? `${match.service} (${match.description})` : 'Custom Service';
}
