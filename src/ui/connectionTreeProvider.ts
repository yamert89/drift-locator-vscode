import * as vscode from 'vscode';
import { DatabaseType, DbConnection } from '../core/types';
import { ConnectionService } from '../services/connectionService';

function getConnectionTooltip(connection: DbConnection): string {
  if (connection.dbType === DatabaseType.SQLite) {
    return `${connection.name} [${connection.dbType}] (${connection.filePath})`;
  }

  const schemaPart =
    connection.dbType !== DatabaseType.MySQL && connection.schema
      ? ` schema=${connection.schema}`
      : '';
  return `${connection.name} [${connection.dbType}] (${connection.host}:${connection.port}/${connection.database})${schemaPart}`;
}

export class ConnectionItem extends vscode.TreeItem {
  constructor(public readonly connection: DbConnection) {
    super(connection.name, vscode.TreeItemCollapsibleState.None);
    this.contextValue = 'connection';
    this.tooltip = getConnectionTooltip(connection);
    this.iconPath = new vscode.ThemeIcon(connection.isValid ? 'pass' : 'error');
  }
}

export class ConnectionTreeProvider implements vscode.TreeDataProvider<ConnectionItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    ConnectionItem | undefined | void
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly connectionService: ConnectionService) {
    this.connectionService.onConnectionsChanged(() => {
      this._onDidChangeTreeData.fire();
    });
  }

  getTreeItem(element: ConnectionItem): vscode.TreeItem {
    return element;
  }

  getChildren(_element?: ConnectionItem): Thenable<ConnectionItem[]> {
    const connections = this.connectionService.getAll();
    return Promise.resolve(connections.map((c) => new ConnectionItem(c)));
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }
}
